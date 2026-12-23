import { PURCHASE_SERIES_KEY, type SettlementBase, type SettlementBaseFilter, type PurchaseIssue, type PurchaseVoidBody } from '@books/shared';

import * as repo from './purchase.documents.repository.js';
import * as core from './purchase.documents.service.js';
import { dependentsError } from './purchase.errors.js';
import { lockSourceDocuments } from './purchase.links.js';
import { goodsReceipts } from './purchase.receipts.js';
import type { PurchaseCtx, PurchaseTypeSpec } from './purchase.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as inventoryService from '../inventory/inventory.service.js';
import * as reviewService from '../review/review.service.js';
import './purchase.posting.js';

/**
 * T-1402: the bill edges on top of the generic core: direct post (D5) and void (D8). The only
 * writers of a purchase voucher and of `purchase_in` stock are here, both through the single
 * posting paths (`accountingService.postVoucher`, `inventoryService.recordMovements`).
 */
export const BILL_SPEC: PurchaseTypeSpec = {
  docType: 'purchase_bill',
  seriesKey: PURCHASE_SERIES_KEY.purchase_bill,
  feature: null,
  headerFields: { supplierBill: true, dueDate: true, purchaseLedger: true, orderFields: false },
  requiresPositiveTotal: true,
  direction: 'purchase',
  stock: { kind: 'purchase_in', direction: 'in' },
  reviewType: 'purchase_bill',
};

const SOURCE = (id: string) => ({ module: 'purchase', type: 'purchase_bill', id });

const SUPPLIER_BILL_INDEX = 'purchase_documents_supplier_bill_key';

/**
 * D5: post a draft. Sequence, all in the request transaction: lock, state and version, validate,
 * date and financial year, number, voucher, stock, status. Any failure rolls back everything,
 * including the number. The caller (controller) has already checked `purchase.approve`, the
 * direct-post gate and `confirmed: true`.
 */
export async function post(ctx: PurchaseCtx, id: string, body: { expectedVersion: number }): Promise<{ warnings: PurchaseIssue[] }> {
  const header = await core.lockDocument(ctx, BILL_SPEC, id);
  core.assertState(header, 'draft', 'posted', body.expectedVersion);
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);

  // Source documents first (ascending id), so the remaining check cannot race a concurrent conversion.
  await lockSourceDocuments(ctx.client, ctx.companyId, lines.map((l) => l.sourceDocumentId).filter((x): x is string => !!x));

  const env = await core.loadEnvironment(ctx);
  const issues = await core.validate(ctx, BILL_SPEC, header, lines, 'post', env);
  core.throwFirstBlocking(issues);
  const receivedApart = await goodsReceipts().billPosting(ctx, id, [...new Set(lines.flatMap((l) => l.sourceDocumentId ?? []))]);

  const { financialYear } = await accountingService.assertDocumentDate(ctx, header.date);
  const assigned = await core.allocateNumber(ctx, BILL_SPEC, header, financialYear);

  const ledgers = await core.ledgersFor(ctx, header, lines, env);
  const built = core.voucherFor(header, lines, ledgers, 'purchase');
  const voucher = await accountingService.postVoucher(
    ctx,
    {
      ...built,
      reference: header.supplierBillNumber,
      referenceDate: header.supplierBillDate,
      narration: null,
      source: SOURCE(id),
      numbering: { assigned },
    },
    { makerUserId: header.createdBy, approvedBy: ctx.actor.userId },
  );

  const warnings: PurchaseIssue[] = [...issues.warnings.filter((w) => !w.code.startsWith('STOCK_'))];
  if (env.inventoryEnabled) {
    const movement = await core.stockLinesOf(ctx, BILL_SPEC, header, lines.filter((l) => !l.sourceDocumentId || !receivedApart.has(l.sourceDocumentId)));
    if (movement.length > 0) {
      const recorded = await inventoryService.recordMovements(ctx, SOURCE(id), { date: header.date, lines: movement });
      await repo.saveLineLots(ctx.client, ctx.companyId, recorded.lots);
      for (const w of recorded.warnings) warnings.push({ code: w.code, params: w.params });
    }
  }

  // The partial unique index is the race guard for the duplicate supplier bill: two concurrent posts of the same
  // bill both pass the check above, the second one fails here once the first commits. A savepoint lets us read
  // the winner and answer with the typed error (the caller's transaction then rolls back voucher, stock, number).
  const supplierBillFyId = header.supplierBillDate ? await core.financialYearIdOf(ctx, header.supplierBillDate) : null;
  await ctx.client.query('SAVEPOINT purchase_bill_post');
  try {
    await repo.markPosted(ctx.client, ctx.companyId, id, {
      number: assigned.number,
      seriesKey: assigned.seriesKey,
      seriesSeq: assigned.seq,
      financialYearId: financialYear.id,
      supplierBillFyId,
      voucherId: voucher.id,
      issuedBy: ctx.actor.userId,
      approvedBy: ctx.actor.userId,
      updatedBy: ctx.actor.userId,
    });
    await ctx.client.query('RELEASE SAVEPOINT purchase_bill_post');
  } catch (err) {
    const e = err as { code?: string; constraint?: string };
    if (e.code === '23505' && e.constraint === SUPPLIER_BILL_INDEX) {
      await ctx.client.query('ROLLBACK TO SAVEPOINT purchase_bill_post');
      const [winner] = header.supplierBillKey
        ? await repo.findDuplicateBills(ctx.client, ctx.companyId, { supplierId: header.supplierId, fyId: supplierBillFyId, key: header.supplierBillKey, excludeId: id, statuses: ['posted'] })
        : [];
      throw new AppError('PURCHASE_SUPPLIER_BILL_DUPLICATE', { documentId: winner?.id ?? '', billId: winner?.id ?? '', supplierBillNumber: header.supplierBillNumber ?? '', number: winner?.number ?? '' }, { cause: err });
    }
    throw err;
  }
  await core.audit(ctx, 'posted', { ...header, number: assigned.number }, lines.length, { voucherNumber: voucher.number });
  return { warnings };
}

/**
 * D8: void (cancel) a posted bill. The voucher and the stock movements are voided, the number
 * stays in the series, and the supplier bill number is free for re-entry. The caller checked
 * `purchase.delete` and the practice-control gate.
 */
export async function voidBill(ctx: PurchaseCtx, id: string, body: PurchaseVoidBody): Promise<{ warnings: PurchaseIssue[] }> {
  const header = await core.lockDocument(ctx, BILL_SPEC, id);
  core.assertState(header, 'posted', 'voided', body.expectedVersion);
  const live = await repo.listLiveDebitNoteNumbers(ctx.client, ctx.companyId, id);
  if (live.length > 0) throw dependentsError('debit_note', live);
  if (!header.voucherId) throw new Error(`purchase bill ${id} is posted without a voucher.`);

  const [voucherRef] = await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.voucherId]);
  if (!voucherRef) throw new Error(`voucher ${header.voucherId} of purchase bill ${id} is missing.`);
  await accountingService.voidVoucher(ctx, header.voucherId, { expectedVersion: voucherRef.version, reason: body.reason, viaSourceModule: 'purchase' });

  const voided = await inventoryService.voidMovements(ctx, SOURCE(id), body.reason);
  await repo.markVoided(ctx.client, ctx.companyId, id, ctx.actor.userId, body.reason);
  // The review item (T-1403) exists only for a bill that went through review.
  if (await reviewService.getReviewHead(ctx.client, ctx.companyId, 'purchase_bill', id)) {
    await reviewService.markVoided(ctx, 'purchase_bill' as never, id, body.reason);
  }
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  await core.audit(ctx, 'voided', header, lines.length, { reason: body.reason });
  return { warnings: voided.warnings.map((w) => ({ code: w.code, params: w.params })) };
}

/** T-1602 D1: read-only settlement base figures of bills for banking. See `SettlementBase`. */
export async function listBillsForSettlement(ctx: PurchaseCtx, filter: SettlementBaseFilter): Promise<SettlementBase[]> {
  return repo.listBillSettlementBases(ctx.client, ctx.companyId, filter);
}
