import * as bills from './purchase.bills.service.js';
import { supplierBillKeyOf } from './purchase.compute.js';
import * as repo from './purchase.documents.repository.js';
import * as core from './purchase.documents.service.js';
import * as purchaseReview from './purchase.review.js';
import type { PurchaseCtx } from './purchase.types.js';
import { AppError } from '../../common/errors.js';
import * as reviewService from '../review/review.service.js';

/** K3: bills that come in from a sheet. The caller has checked `purchase.create`, and `purchase.approve` with the direct-post gate when `post` is set. */
export async function importBill(ctx: PurchaseCtx, body: core.PurchaseBody, opts: { post: boolean }): Promise<{ id: string; posted: boolean }> {
  const { id } = await core.createDraft(ctx, bills.BILL_SPEC, body);
  if (!opts.post || (await needsApproval(ctx, id))) return { id, posted: false };
  await bills.post(ctx, id, { expectedVersion: 1 });
  return { id, posted: true };
}

async function needsApproval(ctx: PurchaseCtx, id: string): Promise<boolean> {
  try {
    await reviewService.assertNoApprovalRule({ client: ctx.client, companyId: ctx.companyId, via: ctx.via }, 'purchase_bill', id);
    return false;
  } catch (error) {
    if (error instanceof AppError && error.reason === 'APPROVAL_RULE_REQUIRES_REVIEW') return true;
    throw error;
  }
}

/** Cancels or discards an imported bill when its import is undone. False when the person had already done so. */
export async function withdrawBill(ctx: PurchaseCtx, id: string, reason: string): Promise<boolean> {
  const header = await core.lockDocument(ctx, bills.BILL_SPEC, id);
  if (header.status === 'posted') {
    await bills.voidBill(ctx, id, { expectedVersion: header.version, reason });
    return true;
  }
  if (header.status !== 'draft') return false;
  await purchaseReview.assertNotUnderReview(ctx, bills.BILL_SPEC, id);
  await core.discardDraft(ctx, bills.BILL_SPEC, id, header.version);
  return true;
}

/** What makes two supplier bill numbers the same one. */
export const billNumberKey = supplierBillKeyOf;

/** Bills in the books, or waiting as drafts, that carry one of these supplier bill numbers. */
export async function listBillsByNumber(ctx: Pick<PurchaseCtx, 'client' | 'companyId'>, numbers: string[]): Promise<repo.SupplierBillInUse[]> {
  return numbers.length === 0 ? [] : repo.findBillsByKey(ctx.client, ctx.companyId, [...new Set(numbers.map(supplierBillKeyOf))]);
}
