import { SALES_SERIES_KEY, type SettlementBase, type SettlementBaseFilter, type SalesIssue, type SalesPostBody, type SalesVoidBody } from '@books/shared';

import * as repo from './sales.documents.repository.js';
import * as core from './sales.documents.service.js';
import { lockSourceDocuments } from './sales.links.js';
import { invoiceTcs } from './sales.tcs.js';
import type { SalesCtx, SalesTypeSpec } from './sales.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as inventoryService from '../inventory/inventory.service.js';
import * as reviewService from '../review/review.service.js';
import { countPostedInvoice } from '../subscriptions/subscriptions.entitlements.js';
import './sales.posting.js';

/**
 * T-1302: the invoice edges on top of the generic core: direct post (D5), void (D8) and copy
 * (D11). The only writers of a sales voucher and of `sale_out` stock are here, both through the
 * single posting paths (`accountingService.postVoucher`, `inventoryService.recordMovements`).
 */
export const INVOICE_SPEC: SalesTypeSpec = {
  docType: 'sales_invoice',
  seriesKey: SALES_SERIES_KEY.sales_invoice,
  feature: null,
  requiresGstin: true,
  headerFields: { dueDate: true, salesLedger: true, validUntil: false },
  requiresPositiveTotal: true,
  direction: 'sale',
  stock: { kind: 'sale_out', direction: 'out' },
  creditLimit: true,
  reviewType: 'sales_invoice',
};

const SOURCE = (id: string) => ({ module: 'sales', type: 'sales_invoice', id });

/**
 * D5: post a draft. Sequence, all in the request transaction: lock, state and version, validate,
 * date and financial year, number, voucher, stock, status. Any failure rolls back everything,
 * including the number. The caller (controller) has already checked `sales.approve`, the
 * direct-post gate and `confirmed: true`.
 */
export async function post(ctx: SalesCtx, id: string, body: Pick<SalesPostBody, 'expectedVersion'>): Promise<{ warnings: SalesIssue[] }> {
  const header = await core.lockDocument(ctx, INVOICE_SPEC, id);
  core.assertState(header, 'draft', 'posted', body.expectedVersion);
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);

  // Source documents first (ascending id), so the remaining check cannot race a concurrent conversion.
  await lockSourceDocuments(ctx.client, ctx.companyId, lines.map((l) => l.sourceDocumentId).filter((x): x is string => !!x));

  const env = await core.loadEnvironment(ctx);
  const issues = await core.validate(ctx, INVOICE_SPEC, header, lines, 'post', env);
  core.throwFirstBlocking(issues);

  const { financialYear } = await accountingService.assertDocumentDate(ctx, header.date);
  const assigned = await core.allocateNumber(ctx, INVOICE_SPEC, header, financialYear);

  const ledgers = await core.ledgersFor(ctx, header, env);
  const built = core.voucherFor(header, ledgers, 'sale');
  const voucher = await accountingService.postVoucher(
    ctx,
    {
      ...built,
      reference: assigned.number,
      referenceDate: header.date,
      narration: null,
      source: SOURCE(id),
      numbering: { assigned: await voucherNumberOf(ctx, header, assigned, financialYear.token) },
    },
    { makerUserId: header.createdBy, approvedBy: ctx.actor.userId },
  );

  const warnings: SalesIssue[] = [...issues.warnings.filter((w) => !w.code.startsWith('STOCK_'))];
  if (env.inventoryEnabled) {
    const movement = await core.stockLinesOf(ctx, INVOICE_SPEC, header, lines);
    if (movement.length > 0) {
      const recorded = await inventoryService.recordMovements(ctx, SOURCE(id), { date: header.date, lines: movement });
      await repo.saveLineLots(ctx.client, ctx.companyId, recorded.lots);
      for (const w of recorded.warnings) warnings.push({ code: w.code, params: w.params });
    }
  }

  await repo.markPosted(ctx.client, ctx.companyId, id, {
    number: assigned.number,
    seriesKey: assigned.seriesKey,
    seriesSeq: assigned.seq,
    financialYearId: financialYear.id,
    voucherId: voucher.id,
    issuedBy: ctx.actor.userId,
    approvedBy: ctx.actor.userId,
    updatedBy: ctx.actor.userId,
  });
  if (header.tcsSectionCode) {
    await invoiceTcs().record(ctx, {
      id, number: assigned.number, date: header.date, customerId: header.customerId, voucherId: voucher.id,
      sectionCode: header.tcsSectionCode, rate: header.tcsRate!, base: header.tcsBase!, amount: header.tcsAmount,
    });
  }
  await countPostedInvoice(ctx.client, ctx.companyId);
  await core.audit(ctx, 'posted', { ...header, number: assigned.number }, lines.length, { voucherNumber: voucher.number });
  return { warnings };
}

/**
 * The voucher takes the invoice's number. One that was numbered elsewhere (K3) may meet a voucher that has it already,
 * from another year or from an import that was undone, so its voucher gets the nearest free one.
 */
async function voucherNumberOf(ctx: SalesCtx, header: repo.HeaderRow, assigned: { number: string; seriesKey: string; seq: number }, fyToken: string): Promise<typeof assigned> {
  if (header.number === null) return assigned;
  const stem = assigned.seriesKey === INVOICE_SPEC.seriesKey ? assigned.number : `IMP/${fyToken}/${assigned.number}`;
  return { ...assigned, number: await accountingService.freeVoucherNumber(ctx, stem) };
}

/**
 * D8: void (cancel) a posted invoice. The voucher and the stock movements are voided, the number
 * stays in the series. The caller checked `sales.delete` and the practice-control gate.
 */
export async function voidInvoice(ctx: SalesCtx, id: string, body: SalesVoidBody, opts: { withdraw?: boolean } = {}): Promise<{ warnings: SalesIssue[] }> {
  const header = await core.lockDocument(ctx, INVOICE_SPEC, id);
  core.assertState(header, 'posted', 'voided', body.expectedVersion);
  const live = await repo.countLiveCreditNotes(ctx.client, ctx.companyId, id);
  if (live > 0) throw new AppError('SALES_DOCUMENT_HAS_DEPENDENTS', { documentType: 'credit_note', count: live });
  if (!header.voucherId) throw new Error(`sales invoice ${id} is posted without a voucher.`);

  const [voucherRef] = await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.voucherId]);
  if (!voucherRef) throw new Error(`voucher ${header.voucherId} of sales invoice ${id} is missing.`);
  await accountingService.voidVoucher(ctx, header.voucherId, { expectedVersion: voucherRef.version, reason: body.reason, viaSourceModule: 'sales' });

  const voided = await inventoryService.voidMovements(ctx, SOURCE(id), body.reason);
  await (opts.withdraw ? repo.markWithdrawn : repo.markVoided)(ctx.client, ctx.companyId, id, ctx.actor.userId, body.reason);
  if (await reviewService.getReviewHead(ctx.client, ctx.companyId, 'sales_invoice', id)) {
    await reviewService.markVoided(ctx, 'sales_invoice', id, body.reason);
  }
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  await core.audit(ctx, 'voided', header, lines.length, { reason: body.reason });
  return { warnings: voided.warnings.map((w) => ({ code: w.code, params: w.params })) };
}

/**
 * D11: a new draft dated today with the source's customer, header fields and lines (item,
 * description, quantity, rate, discount, tax rate), no links and no number. Items, tax rates and
 * the customer are re-resolved, so an inactive one refuses the copy with its reason and line.
 */
export async function copyInvoice(ctx: SalesCtx, id: string): Promise<{ id: string }> {
  const source = await repo.findHeader(ctx.client, ctx.companyId, id);
  if (!source || source.docType !== 'sales_invoice') throw new AppError('SALES_DOCUMENT_NOT_FOUND');
  if (source.status === 'discarded') throw new AppError('SALES_DOCUMENT_STATE_INVALID', { status: source.status, action: 'copied' });
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  const today = await repo.today(ctx.client);

  const created = await core.createDraft(
    ctx,
    INVOICE_SPEC,
    {
      date: today,
      customerId: source.customerId,
      placeOfSupply: source.placeOfSupply,
      shipTo: source.shipToName || source.shipToAddress || source.shipToStateCode ? { name: source.shipToName, address: source.shipToAddress, stateCode: source.shipToStateCode } : null,
      pricesIncludeTax: source.pricesIncludeTax,
      customerReference: source.customerReference,
      notes: source.notes,
      terms: source.terms,
      agentId: source.agentId,
      agentCommissionPercent: source.agentCommissionPercent,
      godownId: source.godownId,
      salesLedgerId: source.salesLedgerId,
      tcsSectionCode: source.tcsSectionCode,
      lines: lines.map((l) => ({
        itemId: l.itemId,
        description: l.description,
        quantity: l.quantity ?? '0',
        unit: l.unit,
        freeQuantity: l.freeQuantity,
        rate: l.rate ?? '0',
        discount: l.discountKind && l.discountValue !== null ? { kind: l.discountKind, value: l.discountValue } : null,
        taxRateId: l.taxRateId,
      })),
    },
    { copiedFromId: id },
  );
  return { id: created.id };
}

/**
 * T-1602 D1: read-only settlement base figures of invoices for banking (the owner of the tables answers; banking
 * never reads them). Company-scoped through the caller's client. See `SettlementBase`.
 */
export async function listInvoicesForSettlement(ctx: SalesCtx, filter: SettlementBaseFilter): Promise<SettlementBase[]> {
  return repo.listInvoiceSettlementBases(ctx.client, ctx.companyId, filter);
}
