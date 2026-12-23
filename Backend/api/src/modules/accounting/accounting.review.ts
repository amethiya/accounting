import { manualVoucherAdapter } from './accounting.review-adapter.js';
import * as service from './accounting.service.js';
import type { AccountingCtx, VoucherDetail, VoucherInput } from './accounting.types.js';
import { AppError } from '../../common/errors.js';
import * as reviewService from '../review/review.service.js';
import type { PolicyCtx, ReviewCtx } from '../review/review.service.js';

/**
 * T-1002 D6 — the composition between the accounting routes and the review
 * engine. The controller only switches to these functions; the rules live in
 * the engine (`modules/review`) and the voucher engine (`accounting.service`).
 * The accounting service itself stays free of review concepts and of
 * permission decisions (T-0801 D9).
 */

const TYPE = 'manual_voucher' as const;

const accountingCtxOf = (ctx: ReviewCtx): AccountingCtx => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });

/** D3: before every direct post (`POST /vouchers` with `post: true` and `POST /vouchers/:id/post`). */
export async function assertDirectPostAllowed(ctx: PolicyCtx): Promise<void> {
  await reviewService.assertDirectPostAllowed(ctx, TYPE);
}

/** M20: a direct post, or an edit of a posted voucher, never steps around an approval rule. Runs in the same transaction, so a refusal undoes the write. */
export async function assertNoApprovalRule(ctx: PolicyCtx, voucherId: string): Promise<void> {
  await reviewService.assertNoApprovalRule(ctx, TYPE, voucherId);
}

/** D4: before editing a POSTED manual voucher, voiding it or reversing it. */
export async function assertPostedChangeAllowed(ctx: PolicyCtx): Promise<void> {
  await reviewService.assertPostedChangeAllowed(ctx, TYPE);
}

/** D5: a draft that has a review item is approved or discarded through `/review/items/:id/*`, never directly. */
export async function assertNotUnderReview(ctx: ReviewCtx, voucherId: string): Promise<void> {
  const head = await reviewService.getReviewHead(ctx.client, ctx.companyId, TYPE, voucherId);
  if (head) throw new AppError('REVIEW_USE_REVIEW_ACTION');
}

/**
 * D5: edit a DRAFT. Without a review item (never submitted) this is the T-0802
 * behaviour. With one, the engine decides who may edit in which state, and the
 * edit is recorded on the timeline with before and after snapshots.
 */
export async function updateDraft(
  ctx: ReviewCtx,
  voucherId: string,
  input: VoucherInput,
  expectedVersion: number,
): Promise<VoucherDetail> {
  const edit = await reviewService.beginContentEdit(ctx, TYPE, voucherId);
  if (edit.mode === 'unreviewed') return service.updateDraftVoucher(accountingCtxOf(ctx), voucherId, input, expectedVersion);
  const before = await manualVoucherAdapter.load(ctx, voucherId, { lock: false });
  const voucher = await service.updateDraftVoucher(accountingCtxOf(ctx), voucherId, input, expectedVersion);
  const after = await manualVoucherAdapter.load(ctx, voucherId, { lock: false });
  await reviewService.recordContentEdit(ctx, TYPE, voucherId, { mode: edit.mode, before: before.snapshot, after: after.snapshot });
  return voucher;
}

/** A void of a posted manual voucher also voids its review item, in the same transaction. */
export async function afterVoid(ctx: ReviewCtx, voucherId: string, reason: string): Promise<void> {
  await reviewService.markVoided(ctx, TYPE, voucherId, reason);
}

/** The `review` field of the voucher views: one lookup for a page, no N+1. */
export async function reviewHeads(
  client: AccountingCtx['client'],
  companyId: string,
  voucherIds: string[],
): Promise<Map<string, { itemId: string; state: string; version: number }>> {
  return reviewService.getReviewHeads(client, companyId, TYPE, voucherIds);
}
