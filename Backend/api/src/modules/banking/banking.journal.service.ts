import type { AllocationTargetType } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as onAccount from './banking.on-account.service.js';
import * as settlements from './banking.settlement.service.js';
import type { BankingCtx } from './banking.types.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import * as accountingService from '../accounting/accounting.service.js';
import type { AccountingCtx, VoucherInput } from '../accounting/accounting.types.js';
import * as reviewService from '../review/review.service.js';

/**
 * For records that stand on one manual voucher and are set against invoices or bills: tax deducted, tax customers held
 * back, small balances. They all write, match and take back that voucher the same way, under the company's review rules.
 */

const VOUCHER = 'manual_voucher' as const;

const acctOf = (ctx: BankingCtx): AccountingCtx => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });
const policyOf = (ctx: BankingCtx): reviewService.PolicyCtx => ({ client: ctx.client, companyId: ctx.companyId, via: ctx.via });

function requireKey(ctx: BankingCtx, permission: PermissionKey): void {
  if (!ctx.permissions.has(permission)) throw new AppError('RBAC_PERMISSION_MISSING', { permission });
}

/** Whether this caller may post straight to the books. The same rule the accounting screens apply to a manual voucher. */
export async function canPostDirect(ctx: BankingCtx): Promise<boolean> {
  if (!ctx.permissions.has('accounting.approve')) return false;
  try {
    await reviewService.assertDirectPostAllowed(policyOf(ctx), VOUCHER);
    return true;
  } catch (error) {
    if (error instanceof AppError && error.reason === 'REVIEW_SUBMISSION_REQUIRED') return false;
    throw error;
  }
}

/** Posts the voucher, or saves it as a draft when asked to or when an approval rule covers its amount. */
export async function writeVoucher(ctx: BankingCtx, input: VoucherInput, post: boolean): Promise<string> {
  const acctx = acctOf(ctx);
  if (post) {
    await reviewService.assertDirectPostAllowed(policyOf(ctx), VOUCHER);
    const amount = input.lines.reduce((a, l) => a.plus(l.debit), new Decimal(0)).toFixed(2);
    if ((await reviewService.approvalRuleFor(policyOf(ctx), VOUCHER, () => Promise.resolve(amount))) === null) {
      return (await accountingService.postVoucher(acctx, input, { approvedBy: ctx.actor.userId })).id;
    }
  }
  // A draft skips the period check, so a locked month is refused here instead of at approval.
  await accountingService.assertDocumentDate(acctx, input.date, { dryRun: true });
  return (await accountingService.createDraftVoucher(acctx, input)).id;
}

export interface JournalTarget {
  targetType: AllocationTargetType;
  targetId: string;
  amount: string;
}

/**
 * Sets a posted voucher against its documents, each up to what is still unpaid. False when nothing was matched: the
 * voucher is not posted, the caller may not match, or the documents are already settled.
 */
export async function matchVoucher(ctx: BankingCtx, voucher: { id: string; status: string }, side: 'receipt' | 'payment', targets: readonly JournalTarget[]): Promise<boolean> {
  if (targets.length === 0 || voucher.status !== 'posted' || !ctx.permissions.has('banking.edit') || (await onAccount.postedChangeBlocked(ctx, side))) return false;
  const current = await onAccount.getVoucherSettlements(ctx, voucher.id);
  if (current.settlements.length > 0) return true;
  const balances = new Map<string, string>();
  for (const type of new Set(targets.map((t) => t.targetType))) {
    const ids = targets.filter((t) => t.targetType === type).map((t) => t.targetId);
    for (const s of await settlements.getSettlements(ctx, type, ids)) balances.set(`${type}:${s.targetId}`, s.balance);
  }
  const allocations = targets
    .map((t) => ({ ...t, amount: Decimal.min(t.amount, balances.get(`${t.targetType}:${t.targetId}`) ?? 0) }))
    .filter((t) => t.amount.gt(0))
    .map((t) => ({ targetType: t.targetType, targetId: t.targetId, amount: t.amount.toFixed(2) }));
  if (allocations.length === 0) return false;
  await onAccount.putVoucherSettlements(ctx, voucher.id, { token: current.token, allocations });
  return true;
}

/** Takes the voucher out of the books: a draft is discarded; a posted one is freed from its documents and voided. */
export async function cancelVoucher(ctx: BankingCtx, v: { id: string; status: string; version: number }, reason: string): Promise<void> {
  const acctx = acctOf(ctx);
  if (v.status === 'draft') {
    requireKey(ctx, 'accounting.edit');
    // Under review, the reviewer decides (the same rule the voucher screens apply).
    if (await reviewService.getReviewHead(ctx.client, ctx.companyId, VOUCHER, v.id)) throw new AppError('REVIEW_USE_REVIEW_ACTION');
    await accountingService.discardDraftVoucher(acctx, v.id, v.version);
    return;
  }
  const matched = await onAccount.matchedByVoucher(ctx, [v.id]);
  if (matched.has(v.id)) {
    const current = await onAccount.getVoucherSettlements(ctx, v.id);
    requireKey(ctx, 'banking.edit');
    await reviewService.assertPostedChangeAllowed(policyOf(ctx), await onAccount.settlementDocType(ctx, v.id));
    await onAccount.putVoucherSettlements(ctx, v.id, { token: current.token, allocations: [] });
  }
  requireKey(ctx, 'accounting.delete');
  await reviewService.assertPostedChangeAllowed(policyOf(ctx), VOUCHER);
  await accountingService.voidVoucher(acctx, v.id, { expectedVersion: v.version, reason });
  await reviewService.markVoided(ctx, VOUCHER, v.id, reason);
}
