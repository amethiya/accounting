import {
  BANKING_BOUNCE_VOUCHER_SOURCE,
  chequeRegisterStatus,
  type BounceChequeBody,
  type BounceChequePreviewResponse,
  type BounceChequeResponse,
  type BouncePreviewBody,
  type ChequeListQuery,
  type ChequeListResponse,
  type ChequeRegisterRow,
  type MarkPresentedBody,
  type VoucherPreview,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './banking.cheques.repository.js';
import * as docRepo from './banking.documents.repository.js';
import { counterpartyLedgerOf, getDetail, lockDocument, resolveCounterparty } from './banking.documents.service.js';
import { bounceNarration, buildBounceVoucher } from './banking.posting.js';
import { staleChequeMatchIds } from './banking.reconciliation.stale.js';
import { getSettlements, lockTargets } from './banking.settlement.service.js';
import type { BankingCtx } from './banking.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-1606: the cheque register. A cheque lives on its banking document (T-1601 D7); the register is a view over those
 * rows and the status is derived, never stored (`deriveChequeStatus`). Runs in the caller's transaction through
 * `ctx.client`. Bounce (Q-BNK-06 A) and the PDC `due` status (Q-BNK-05) are built on the recommended options.
 */

const DOC_TYPES = ['receipt', 'payment', 'contra'] as const;

/** Rows to the contract shape: ledger names, review heads and the bounce voucher number resolved in batches. */
async function toViews(ctx: BankingCtx, rows: repo.ChequeRow[]): Promise<ChequeRegisterRow[]> {
  const ledgerIds = [...new Set(rows.flatMap((r) => [r.cashBankLedgerId, ...(r.contraToLedgerId ? [r.contraToLedgerId] : [])]))];
  const ledgers = new Map((await mastersService.listReportLedgers(ctx.client, ctx.companyId, ledgerIds)).map((l) => [l.id, l.name]));
  const heads = new Map<string, ChequeRegisterRow['review']>();
  for (const docType of DOC_TYPES) {
    const ids = rows.filter((r) => r.docType === docType).map((r) => r.id);
    if (ids.length === 0) continue;
    for (const [id, head] of await reviewService.getReviewHeads(ctx.client, ctx.companyId, docType, ids)) heads.set(id, head);
  }
  const bounceIds = rows.flatMap((r) => (r.bounceVoucherId ? [r.bounceVoucherId] : []));
  const vouchers = new Map((bounceIds.length > 0 ? await accountingService.getVoucherRefs(ctx.client, ctx.companyId, bounceIds) : []).map((v) => [v.id, v.number]));

  return rows.map((r) => ({
    documentId: r.id,
    docType: r.docType,
    documentNumber: r.number,
    documentStatus: r.status,
    direction: r.docType === 'receipt' ? 'received' : 'issued',
    chequeNumber: r.chequeNumber,
    chequeDate: r.chequeDate,
    // The drawee bank is captured on received cheques only.
    chequeBank: r.docType === 'receipt' ? r.chequeBank : null,
    amount: r.amount,
    counterparty:
      r.docType === 'contra'
        ? r.contraToLedgerId
          ? { kind: 'ledger' as const, id: r.contraToLedgerId, name: ledgers.get(r.contraToLedgerId) ?? '' }
          : null
        : r.counterpartyKind
          ? { kind: r.counterpartyKind, id: (r.counterpartyKind === 'party' ? r.partyId : r.counterpartyLedgerId) ?? '', name: r.counterpartyName ?? '' }
          : null,
    bankLedger: { id: r.cashBankLedgerId, name: ledgers.get(r.cashBankLedgerId) ?? '' },
    registerStatus: r.registerStatus,
    presentedOn: r.presentedOn,
    cleared: r.clearedMatchId && r.clearedOn ? { matchId: r.clearedMatchId, clearedOn: r.clearedOn } : null,
    bounce:
      r.bouncedOn && r.bounceVoucherId
        ? { on: r.bouncedOn, reason: r.bounceReason ?? '', charges: r.bounceCharges, voucher: { id: r.bounceVoucherId, number: vouchers.get(r.bounceVoucherId) ?? '' } }
        : null,
    review: heads.get(r.id) ?? null,
    version: r.version,
  }));
}

/** T-6505: post-dated cheques whose day has come, for the morning check. */
export const waitingCheques = repo.countWaitingCheques;

/** #1: the register page plus the per-status counts of the current filter (without `status`). */
export async function list(ctx: BankingCtx, query: ChequeListQuery): Promise<ChequeListResponse> {
  const today = await docRepo.today(ctx.client);
  const { rows, total, counts } = await repo.listCheques(ctx.client, ctx.companyId, today, await staleChequeMatchIds(ctx), query);
  const full = Object.fromEntries(chequeRegisterStatus.options.map((s) => [s, counts[s] ?? 0])) as ChequeListResponse['counts'];
  return {
    data: await toViews(ctx, rows),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    counts: full,
  };
}

async function viewOf(ctx: BankingCtx, documentId: string): Promise<ChequeRegisterRow> {
  const today = await docRepo.today(ctx.client);
  const row = await repo.findCheque(ctx.client, ctx.companyId, today, await staleChequeMatchIds(ctx), documentId);
  if (!row) throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
  return (await toViews(ctx, [row]))[0]!;
}

const stateInvalid = (status: string): AppError => new AppError('BANKING_CHEQUE_STATE_INVALID', { status, action: 'marked presented' });

/**
 * #2 (D3): mark a posted cheque presented, or unmark it (`presentedOn: null`). Allowed while the cheque is `pending` or
 * `presented`; a cleared, bounced, cancelled or draft cheque is `BANKING_CHEQUE_STATE_INVALID`. The date is not before
 * the document date and not after today. Not a books change (no voucher, no review gate).
 */
export async function markPresented(ctx: BankingCtx, documentId: string, body: MarkPresentedBody): Promise<{ cheque: ChequeRegisterRow }> {
  const header = await lockDocument(ctx, documentId);
  if (header.instrument !== 'cheque' || !header.chequeNumber) throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
  if (header.version !== body.expectedVersion) throw new AppError('BANKING_VERSION_CONFLICT');
  const current = await viewOf(ctx, documentId);
  // A draft reads `post_dated` or `due`, never `pending`, so the register status alone excludes it; the document state is checked as well.
  if (header.status !== 'posted' || (current.registerStatus !== 'pending' && current.registerStatus !== 'presented')) throw stateInvalid(header.status === 'posted' ? current.registerStatus : header.status);
  if (body.presentedOn !== null) {
    const today = await docRepo.today(ctx.client);
    if (body.presentedOn < header.date || body.presentedOn > today) throw stateInvalid(current.registerStatus);
  }
  await repo.setPresentedOn(ctx.client, ctx.companyId, documentId, body.presentedOn, ctx.actor.userId);
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.BANKING_CHEQUE_PRESENTED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'banking_document',
      entityId: documentId,
      summary: { docType: header.docType, number: header.number, chequeNumber: header.chequeNumber, previousPresentedOn: header.presentedOn, presentedOn: body.presentedOn },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
  return { cheque: await viewOf(ctx, documentId) };
}

// ------------------------------------------------------------------- bounce (D4, D5)

/** The document type of a cheque document (for the posted-change gate); not found when it is not a cheque of this company. */
export async function documentTypeOf(ctx: BankingCtx, documentId: string): Promise<'receipt' | 'payment' | 'contra'> {
  const header = await docRepo.findHeader(ctx.client, ctx.companyId, documentId);
  if (!header || header.instrument !== 'cheque') throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
  return header.docType;
}

const ZERO = new Decimal(0);

interface BounceCheck {
  header: Awaited<ReturnType<typeof lockDocument>>;
  counterpartyLedgerId: string;
  charges: { amount: string; ledgerId: string } | null;
  voucher: ReturnType<typeof buildBounceVoucher>;
}

const dateError = (code: 'DATE_RANGE_INVALID'): AppError => new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { bouncedOn: [{ code }] } });

/** The shared checks of preview and bounce: state, cleared, dates, charges ledger; then the voucher (D5). */
async function checkBounce(ctx: BankingCtx, header: BounceCheck['header'], body: BouncePreviewBody): Promise<BounceCheck> {
  if (header.instrument !== 'cheque' || !header.chequeNumber) throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
  if (header.status !== 'posted') throw new AppError('BANKING_CHEQUE_STATE_INVALID', { status: header.status, action: 'bounced' });
  const current = await viewOf(ctx, header.id);
  if (current.registerStatus === 'cleared') throw new AppError('BANKING_CHEQUE_CLEARED');
  if (current.registerStatus !== 'pending' && current.registerStatus !== 'presented') throw new AppError('BANKING_CHEQUE_STATE_INVALID', { status: current.registerStatus, action: 'bounced' });
  if (body.bouncedOn < header.date) throw dateError('DATE_RANGE_INVALID');
  await accountingService.assertDocumentDate(ctx, body.bouncedOn, { dryRun: true });

  let charges: BounceCheck['charges'] = null;
  if (body.charges) {
    if (header.docType === 'contra') throw new AppError('BANKING_CHEQUE_CHARGES_NOT_ALLOWED', { status: header.status });
    // The charges ledger follows the counterparty ledger rules (T-1603 D2): active, not cash/bank, party control or Duties & Taxes.
    const ledger = await resolveCounterparty(ctx, { kind: 'ledger', ledgerId: body.charges.ledgerId }, header.cashBankLedgerId);
    charges = { amount: new Decimal(body.charges.amount).toFixed(2), ledgerId: ledger.ledgerId! };
  }
  const counterpartyLedgerId = await counterpartyLedgerOf(ctx, header);
  const voucher = buildBounceVoucher({ docType: header.docType, amount: header.amount, chequeNumber: header.chequeNumber }, { cashBank: header.cashBankLedgerId, counterparty: counterpartyLedgerId }, charges);
  return { header, counterpartyLedgerId, charges, voucher };
}

async function voucherPreviewOf(ctx: BankingCtx, c: BounceCheck, bouncedOn: string, reason: string): Promise<VoucherPreview> {
  const info = new Map((await mastersService.listReportLedgers(ctx.client, ctx.companyId, c.voucher.lines.map((l) => l.ledgerId))).map((l) => [l.id, l]));
  const totalDebit = c.voucher.lines.reduce((sum, l) => sum.plus(l.debit), ZERO);
  const totalCredit = c.voucher.lines.reduce((sum, l) => sum.plus(l.credit), ZERO);
  return {
    type: c.voucher.type,
    date: bouncedOn,
    narration: bounceNarration(c.header.chequeNumber!, reason),
    lines: c.voucher.lines.map((l) => ({
      ledgerId: l.ledgerId,
      ledgerName: info.get(l.ledgerId)?.name ?? '',
      groupName: info.get(l.ledgerId)?.groupName ?? '',
      debit: l.debit,
      credit: l.credit,
      narration: l.narration ?? null,
    })),
    totalDebit: totalDebit.toFixed(2),
    totalCredit: totalCredit.toFixed(2),
    balanced: totalDebit.eq(totalCredit),
  } as VoucherPreview;
}

/** #3: the voucher the bounce would post and the balances of the targets it opens again. Writes nothing. */
export async function previewBounce(ctx: BankingCtx, documentId: string, body: BouncePreviewBody): Promise<BounceChequePreviewResponse> {
  const header = await docRepo.findHeader(ctx.client, ctx.companyId, documentId);
  if (!header) throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
  const check = await checkBounce(ctx, header, body);
  const live = await docRepo.listLiveAllocations(ctx.client, ctx.companyId, documentId);
  const released: BounceChequePreviewResponse['releasedAllocations'] = [];
  for (const targetType of ['sales_invoice', 'purchase_bill', 'expense'] as const) {
    const rows = live.filter((a) => a.targetType === targetType);
    if (rows.length === 0) continue;
    const balances = new Map((await getSettlements(ctx, targetType, rows.map((r) => r.targetId))).map((s) => [s.targetId, s.balance]));
    for (const a of rows) {
      const now = new Decimal(balances.get(a.targetId) ?? '0');
      // Releasing a `settle` allocation raises the balance; releasing a `refund` allocation lowers it.
      const after = a.effect === 'settle' ? now.plus(a.amount) : now.minus(a.amount);
      released.push({ targetType, number: a.targetNumber, amount: a.amount, balanceAfter: after.toFixed(2) });
    }
  }
  return { voucherPreview: await voucherPreviewOf(ctx, check, body.bouncedOn, ''), releasedAllocations: released };
}

/**
 * #4 (D4): record the bounce in the request transaction: lock the document, lock the allocation targets, post the
 * reversing voucher through accounting's single posting path, release the live allocations `bounced`, mark the
 * document, audit. The original voucher stays posted. Not undoable in v1 (Q-BNK-10 A). The controller has checked
 * `banking.approve`, the posted-change gate and `confirmed`.
 */
export async function bounce(ctx: BankingCtx, documentId: string, body: BounceChequeBody): Promise<BounceChequeResponse> {
  const header = await lockDocument(ctx, documentId);
  if (header.instrument !== 'cheque' || !header.chequeNumber) throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
  if (header.status === 'posted' && header.version !== body.expectedVersion) throw new AppError('BANKING_VERSION_CONFLICT');
  const live = await docRepo.listLiveAllocations(ctx.client, ctx.companyId, documentId);
  await lockTargets(ctx, live);
  const check = await checkBounce(ctx, header, body);
  if (header.version !== body.expectedVersion) throw new AppError('BANKING_VERSION_CONFLICT');

  const voucher = await accountingService.postVoucher(
    ctx,
    {
      type: check.voucher.type,
      date: body.bouncedOn,
      lines: check.voucher.lines,
      reference: header.chequeNumber,
      referenceDate: null,
      narration: bounceNarration(header.chequeNumber, body.reason),
      source: { module: 'banking', type: BANKING_BOUNCE_VOUCHER_SOURCE, id: documentId },
    },
    { makerUserId: ctx.actor.userId, approvedBy: ctx.actor.userId },
  );
  await docRepo.releaseLiveAllocations(ctx.client, ctx.companyId, documentId, 'bounced', ctx.actor.userId);
  await docRepo.markBounced(
    ctx.client,
    ctx.companyId,
    documentId,
    { bouncedOn: body.bouncedOn, reason: body.reason, charges: check.charges?.amount ?? null, chargesLedgerId: check.charges?.ledgerId ?? null, voucherId: voucher.id },
    ctx.actor.userId,
  );
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.BANKING_CHEQUE_BOUNCED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'banking_document',
      entityId: documentId,
      summary: {
        docType: header.docType,
        number: header.number,
        chequeNumber: header.chequeNumber,
        bouncedOn: body.bouncedOn,
        charges: check.charges?.amount ?? null,
        voucherNumber: voucher.number,
        releasedAllocations: live.length,
      },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
  return { cheque: await viewOf(ctx, documentId), document: await getDetail(ctx, documentId) };
}
