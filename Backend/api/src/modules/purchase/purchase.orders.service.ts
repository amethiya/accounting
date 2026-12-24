import { PURCHASE_SERIES_KEY, type PurchaseIssue, type PurchaseOrderCloseBody, type PurchaseVoidBody } from '@books/shared';

import * as repo from './purchase.documents.repository.js';
import * as core from './purchase.documents.service.js';
import { dependentsError } from './purchase.errors.js';
import * as ordersRepo from './purchase.orders.repository.js';
import { goodsReceipts } from './purchase.receipts.js';
import type { PurchaseCtx, PurchaseTypeSpec } from './purchase.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as reviewService from '../review/review.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * T-1404: the purchase order edges on top of the generic core: issue (D2), close and reopen (D5)
 * and void. A purchase order posts nothing to the books and moves no stock (Q-PUR-15 A: the bill is
 * the goods receipt), so nothing here writes a voucher or a stock movement.
 */
export const PURCHASE_ORDER_SPEC: PurchaseTypeSpec = {
  docType: 'purchase_order',
  seriesKey: PURCHASE_SERIES_KEY.purchase_order,
  feature: 'purchase_orders',
  headerFields: { supplierBill: false, dueDate: false, purchaseLedger: false, orderFields: true },
  requiresPositiveTotal: false,
  direction: null,
  stock: null,
  reviewType: 'purchase_order',
};

/** The company feature behind the type must be on (create and convert-from); an existing order stays readable when it is off. */
export async function assertFeature(ctx: PurchaseCtx): Promise<void> {
  if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'purchase_orders'))) {
    throw new AppError('PURCHASE_FEATURE_DISABLED', { feature: 'purchase_orders' });
  }
}

/**
 * D2: issue a draft. Sequence, all in the request transaction: lock, state and version, validation,
 * date and financial year, number, status. Any failure rolls back everything, including the number.
 * The caller (controller or review adapter) has already checked the permission key and the gates.
 */
export async function issue(ctx: PurchaseCtx, id: string, body: { expectedVersion: number }): Promise<{ warnings: PurchaseIssue[] }> {
  const header = await core.lockDocument(ctx, PURCHASE_ORDER_SPEC, id);
  core.assertState(header, 'draft', 'issued', body.expectedVersion);
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);

  const env = await core.loadEnvironment(ctx);
  const issues = await core.validate(ctx, PURCHASE_ORDER_SPEC, header, lines, 'post', env);
  core.throwFirstBlocking(issues);

  const { financialYear } = await accountingService.assertDocumentDate(ctx, header.date);
  const assigned = await core.allocateNumber(ctx, PURCHASE_ORDER_SPEC, header, financialYear);
  await ordersRepo.markIssued(ctx.client, ctx.companyId, id, {
    number: assigned.number,
    seriesKey: assigned.seriesKey,
    seriesSeq: assigned.seq,
    financialYearId: financialYear.id,
    issuedBy: ctx.actor.userId,
    approvedBy: ctx.actor.userId,
    updatedBy: ctx.actor.userId,
  });
  await goodsReceipts().orderIssued(ctx, id);
  await core.audit(ctx, 'issued', { ...header, number: assigned.number }, lines.length);
  return { warnings: issues.warnings };
}

/**
 * Void an issued order (the number stays in the series). Refused while any live bill takes lines
 * from it (D5). The caller checked `purchase.delete` and the practice-control gate.
 */
export async function voidOrder(ctx: PurchaseCtx, id: string, body: PurchaseVoidBody): Promise<void> {
  const header = await core.lockDocument(ctx, PURCHASE_ORDER_SPEC, id);
  core.assertState(header, 'issued', 'voided', body.expectedVersion);
  const live = await ordersRepo.listLiveBillNumbers(ctx.client, ctx.companyId, id);
  if (live.length > 0) throw dependentsError('purchase_bill', live);
  await goodsReceipts().orderVoiding(ctx, id);
  await repo.markVoided(ctx.client, ctx.companyId, id, ctx.actor.userId, body.reason);
  if (await reviewService.getReviewHead(ctx.client, ctx.companyId, 'purchase_order', id)) {
    await reviewService.markVoided(ctx, 'purchase_order' as Parameters<typeof reviewService.markVoided>[1], id, body.reason);
  }
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  await core.audit(ctx, 'voided', header, lines.length, { reason: body.reason });
}

/** D5: close an issued order (the supplier will not deliver the rest). */
export async function closeOrder(ctx: PurchaseCtx, id: string, body: PurchaseOrderCloseBody): Promise<void> {
  const header = await core.lockDocument(ctx, PURCHASE_ORDER_SPEC, id);
  core.assertState(header, 'issued', 'closed', body.expectedVersion);
  if (header.closedAt !== null) throw new AppError('PURCHASE_DOCUMENT_STATE_INVALID', { status: 'closed', action: 'closed' });
  await ordersRepo.setClosed(ctx.client, ctx.companyId, id, ctx.actor.userId, body.reason?.length ? body.reason : null);
  await core.audit(ctx, 'closed', header, (await repo.listLines(ctx.client, ctx.companyId, id)).length, { reason: body.reason ?? null });
}

/** D5: reopen a closed order. */
export async function reopenOrder(ctx: PurchaseCtx, id: string, body: PurchaseOrderCloseBody): Promise<void> {
  const header = await core.lockDocument(ctx, PURCHASE_ORDER_SPEC, id);
  core.assertState(header, 'issued', 'reopened', body.expectedVersion);
  if (header.closedAt === null) throw new AppError('PURCHASE_DOCUMENT_STATE_INVALID', { status: 'open', action: 'reopened' });
  await ordersRepo.setReopened(ctx.client, ctx.companyId, id, ctx.actor.userId);
  await core.audit(ctx, 'reopened', header, (await repo.listLines(ctx.client, ctx.companyId, id)).length);
}
