import { SALES_SERIES_KEY, type OrderCloseBody, type QuotationOutcomeBody, type SalesDocType, type SalesIssue, type SalesVoidBody } from '@books/shared';

import * as repo from './sales.documents.repository.js';
import * as core from './sales.documents.service.js';
import { lockSourceDocuments } from './sales.links.js';
import * as ordersRepo from './sales.orders.repository.js';
import type { SalesCtx, SalesTypeSpec } from './sales.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as inventoryService from '../inventory/inventory.service.js';
import * as reviewService from '../review/review.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * T-1304: the edges for quotations, proforma invoices, sales orders and delivery challans on top of the generic core:
 * issue (D2), challan stock (D4), quotation outcome (D6), close and reopen (D7) and void. These
 * types post nothing to the books (no voucher is ever written here); only a challan writes
 * stock, through `inventoryService.recordMovements`, the one writer of the stock ledger.
 */

export const QUOTATION_SPEC: SalesTypeSpec = {
  docType: 'quotation',
  seriesKey: SALES_SERIES_KEY.quotation,
  feature: 'quotations',
  requiresGstin: false,
  headerFields: { dueDate: false, salesLedger: false, validUntil: true },
  requiresPositiveTotal: false,
  direction: null,
  stock: null,
  creditLimit: false,
  reviewType: 'quotation',
};

/** A bill sent before the sale: numbered and issued like a quotation, never posted, and no stock leaves. */
export const PROFORMA_SPEC: SalesTypeSpec = {
  ...QUOTATION_SPEC,
  docType: 'proforma_invoice',
  seriesKey: SALES_SERIES_KEY.proforma_invoice,
  feature: 'proforma_invoices',
  reviewType: 'proforma_invoice',
};

export const SALES_ORDER_SPEC: SalesTypeSpec = {
  docType: 'sales_order',
  seriesKey: SALES_SERIES_KEY.sales_order,
  feature: 'sales_orders',
  requiresGstin: false,
  headerFields: { dueDate: false, salesLedger: false, validUntil: false },
  requiresPositiveTotal: false,
  direction: null,
  stock: null,
  creditLimit: false,
  reviewType: 'sales_order',
};

/** A challan shows value and tax (Rule 55), so it is a GST document: the company needs its GSTIN to issue one. */
export const CHALLAN_SPEC: SalesTypeSpec = {
  docType: 'delivery_challan',
  seriesKey: SALES_SERIES_KEY.delivery_challan,
  feature: 'delivery_challans',
  requiresGstin: true,
  headerFields: { dueDate: false, salesLedger: false, validUntil: false },
  requiresPositiveTotal: false,
  direction: null,
  stock: { kind: 'challan_out', direction: 'out' },
  creditLimit: false,
  reviewType: 'delivery_challan',
};

export const ORDER_SPECS: Readonly<Record<'quotation' | 'proforma_invoice' | 'sales_order' | 'delivery_challan', SalesTypeSpec>> = {
  quotation: QUOTATION_SPEC,
  proforma_invoice: PROFORMA_SPEC,
  sales_order: SALES_ORDER_SPEC,
  delivery_challan: CHALLAN_SPEC,
};

export function specOf(type: SalesDocType): SalesTypeSpec {
  if (type in ORDER_SPECS) return ORDER_SPECS[type as keyof typeof ORDER_SPECS];
  throw new Error(`sales.orders: no order-like spec for "${type}".`);
}

// The stock ledger resolves a challan movement's document number through its owner (T-1201 D9).
inventoryService.registerStockSource('delivery_challan', {
  ownerModule: 'sales',
  documentNumbers: (client, companyId, ids) => repo.documentNumbers(client, companyId, 'delivery_challan', ids),
  partyNames: repo.partyNames,
});

const SOURCE = (id: string) => ({ module: 'sales', type: 'delivery_challan', id });

/** The company feature behind the type must be on (create and convert); an existing document stays readable when it is off. */
export async function assertFeature(ctx: SalesCtx, spec: SalesTypeSpec): Promise<void> {
  if (spec.feature && !(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, spec.feature))) {
    throw new AppError('SALES_FEATURE_DISABLED', { feature: spec.feature });
  }
}

/** A challan needs the company GSTIN already when it is created (D1). */
export async function assertCanCreate(ctx: SalesCtx, spec: SalesTypeSpec): Promise<void> {
  await assertFeature(ctx, spec);
  if (spec.requiresGstin) {
    const env = await core.loadEnvironment(ctx);
    if (!env.company.gstin) throw new AppError('SALES_COMPANY_GSTIN_REQUIRED');
  }
}

/**
 * D2: issue a draft. Sequence, all in the request transaction: lock, state and version, source
 * locks, validation (an over-conversion blocks, T-1302 D9), date and financial year, number,
 * stock (challan only), status. Any failure rolls back everything, including the number. The caller
 * (controller or review adapter) has already checked the permission key and the gates.
 */
export async function issue(ctx: SalesCtx, spec: SalesTypeSpec, id: string, body: { expectedVersion: number }): Promise<{ warnings: SalesIssue[] }> {
  const header = await core.lockDocument(ctx, spec, id);
  core.assertState(header, 'draft', 'issued', body.expectedVersion);
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);

  // Source documents first (ascending id), so the remaining check cannot race a concurrent conversion.
  await lockSourceDocuments(ctx.client, ctx.companyId, lines.map((l) => l.sourceDocumentId).filter((x): x is string => !!x));

  const env = await core.loadEnvironment(ctx);
  const issues = await core.validate(ctx, spec, header, lines, 'post', env);
  core.throwFirstBlocking(issues);

  const { financialYear } = await accountingService.assertDocumentDate(ctx, header.date);
  const assigned = await core.allocateNumber(ctx, spec, header, financialYear);

  // The stock warning comes from the movement itself below, so the preview's copy is dropped.
  const warnings: SalesIssue[] = issues.warnings.filter((w) => !w.code.startsWith('STOCK_'));
  if (spec.stock && env.inventoryEnabled) {
    const movement = await core.stockLinesOf(ctx, spec, header, lines);
    if (movement.length > 0) {
      const recorded = await inventoryService.recordMovements(ctx, SOURCE(id), { date: header.date, lines: movement });
      await repo.saveLineLots(ctx.client, ctx.companyId, recorded.lots);
      for (const w of recorded.warnings) warnings.push({ code: w.code, params: w.params });
    }
  }

  await ordersRepo.markIssued(ctx.client, ctx.companyId, id, {
    number: assigned.number,
    seriesKey: assigned.seriesKey,
    seriesSeq: assigned.seq,
    financialYearId: financialYear.id,
    issuedBy: ctx.actor.userId,
    approvedBy: ctx.actor.userId,
    updatedBy: ctx.actor.userId,
  });
  await core.audit(ctx, 'issued', { ...header, number: assigned.number }, lines.length);
  return { warnings };
}

/**
 * Void an issued document (the number stays in the series). Refused while any live document takes
 * lines from it (D4, D7). A challan also voids its stock movements (the movement date must be open).
 * The caller checked `sales.delete` and the practice-control gate.
 */
export async function voidDocument(ctx: SalesCtx, spec: SalesTypeSpec, id: string, body: SalesVoidBody): Promise<{ warnings: SalesIssue[] }> {
  const header = await core.lockDocument(ctx, spec, id);
  core.assertState(header, 'issued', 'voided', body.expectedVersion);
  const dependents = await ordersRepo.countLiveTargets(ctx.client, ctx.companyId, id);
  const first = dependents[0];
  if (first) throw new AppError('SALES_DOCUMENT_HAS_DEPENDENTS', { documentType: first.docType, count: first.count });

  let warnings: SalesIssue[] = [];
  if (spec.stock) {
    const voided = await inventoryService.voidMovements(ctx, SOURCE(id), body.reason);
    warnings = voided.warnings.map((w) => ({ code: w.code, params: w.params }));
  }
  await repo.markVoided(ctx.client, ctx.companyId, id, ctx.actor.userId, body.reason);
  if (await reviewService.getReviewHead(ctx.client, ctx.companyId, spec.reviewType, id)) {
    await reviewService.markVoided(ctx, spec.reviewType as Parameters<typeof reviewService.markVoided>[1], id, body.reason);
  }
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  await core.audit(ctx, 'voided', header, lines.length, { reason: body.reason });
  return { warnings };
}

/**
 * D6: accept, decline or reopen a quotation (`open`). An issued quotation only; one that has live
 * targets cannot be declined. Converting sets `accepted` by itself (conversions service).
 */
export async function setQuotationOutcome(ctx: SalesCtx, id: string, body: QuotationOutcomeBody): Promise<void> {
  const header = await core.lockDocument(ctx, QUOTATION_SPEC, id);
  core.assertState(header, 'issued', 'updated', body.expectedVersion);
  if (body.outcome === 'declined' && (await ordersRepo.countLiveTargets(ctx.client, ctx.companyId, id)).length > 0) {
    throw new AppError('SALES_QUOTATION_OUTCOME_INVALID');
  }
  if (header.quotationOutcome === body.outcome) return;
  await ordersRepo.setOutcome(ctx.client, ctx.companyId, id, body.outcome, ctx.actor.userId);
  await core.audit(ctx, 'outcome_set', header, (await repo.listLines(ctx.client, ctx.companyId, id)).length, { outcome: body.outcome, previousOutcome: header.quotationOutcome });
}

/** D7: close an issued sales order (the customer cancelled it half-way). */
export async function closeOrder(ctx: SalesCtx, id: string, body: OrderCloseBody): Promise<void> {
  const header = await core.lockDocument(ctx, SALES_ORDER_SPEC, id);
  core.assertState(header, 'issued', 'closed', body.expectedVersion);
  if (header.closedAt !== null) throw new AppError('SALES_DOCUMENT_STATE_INVALID', { status: 'closed', action: 'closed' });
  await ordersRepo.setClosed(ctx.client, ctx.companyId, id, ctx.actor.userId, body.reason?.length ? body.reason : null);
  await core.audit(ctx, 'closed', header, (await repo.listLines(ctx.client, ctx.companyId, id)).length, { reason: body.reason ?? null });
}

/** D7: reopen a closed sales order. */
export async function reopenOrder(ctx: SalesCtx, id: string, body: OrderCloseBody): Promise<void> {
  const header = await core.lockDocument(ctx, SALES_ORDER_SPEC, id);
  core.assertState(header, 'issued', 'reopened', body.expectedVersion);
  if (header.closedAt === null) throw new AppError('SALES_DOCUMENT_STATE_INVALID', { status: 'open', action: 'reopened' });
  await ordersRepo.setReopened(ctx.client, ctx.companyId, id, ctx.actor.userId);
  await core.audit(ctx, 'reopened', header, (await repo.listLines(ctx.client, ctx.companyId, id)).length);
}
