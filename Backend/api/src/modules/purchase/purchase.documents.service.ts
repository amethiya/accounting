import {
  PLACE_OF_SUPPLY_CODES,
  PRICE_HISTORY_ROWS,
  PURCHASE_MAX_LINES,
  narrationFor,
  stateKindOf,
  itemUnitViews,
  lineRateInUnit,
  stockQuantityOf,
  type LotPickView,
  type Paginated,
  type PriceHistoryQuery,
  type PriceHistoryResponse,
  type PurchaseDefaultsView,
  type PurchaseDocumentDetail,
  type PurchaseDocumentLineView,
  type PurchaseDocumentListQuery,
  type PurchaseDocumentSummary,
  type PurchaseHeaderInput,
  type PurchaseIssue,
  type PurchaseIssues,
  type PurchaseLineInput,
  type VoucherPreview,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { addDaysIso, computeForSave, supplierBillKeyOf } from './purchase.compute.js';
import * as repo from './purchase.documents.repository.js';
import { conversionIssues, consumptionByType, linksFor, lockSourceDocuments, resolveSources } from './purchase.links.js';
import * as ordersRepo from './purchase.orders.repository.js';
import {
  buildPurchaseVoucher,
  purchaseTaxComponents,
  PurchaseVoucherBuildError,
  type PurchaseDirection,
  type PurchaseVoucherLedgers,
} from './purchase.posting.js';
import type { PurchaseCtx, PurchaseExtraHeader, PurchaseTypeSpec } from './purchase.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { checkRequired, report } from '../../common/entry-rules.js';
import { AppError } from '../../common/errors.js';
import { resolveLineUnit } from '../../common/line-units.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as bankingSettlement from '../banking/banking.settlement.service.js';
import * as inventoryService from '../inventory/inventory.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as numberingService from '../numbering/numbering.service.js';
import * as reviewService from '../review/review.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1402 D1: the generic purchase document core. For any `doc_type` it implements save (create and
 * update, which resolve, snapshot and compute), discard, list, detail, validate, number allocation
 * and the row lock. Posting and voiding are the bill service's (this ticket), issuing the purchase
 * order's (T-1404), the debit note's (T-1405). Nothing here writes a voucher or a stock movement.
 *
 * Every function runs in the CALLER's transaction through `ctx.client` and never begins, commits
 * or rolls back. The service takes no permission decisions: the controller does.
 */

export type PurchaseBody = PurchaseHeaderInput & PurchaseExtraHeader;

const ZERO = new Decimal(0);
const fixed4 = (v: string): string => new Decimal(v).toFixed(4);
const pct = (v: Decimal.Value): string => new Decimal(v).toDecimalPlaces(4).toFixed(4).replace(/0{1,2}$/, '');

// ----------------------------------------------------------------- environment

export interface Environment {
  defaults: Awaited<ReturnType<typeof settingsService.getDocumentDefaults>>;
  company: { gstin: string | null; stateCode: string | null };
  inventoryEnabled: boolean;
  multiGodown: boolean;
  today: string;
}

export async function loadEnvironment(ctx: PurchaseCtx): Promise<Environment> {
  const defaults = await settingsService.getDocumentDefaults(ctx.client, ctx.companyId);
  const company = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  const inventoryEnabled = await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'inventory');
  const multiGodown = await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'multi_godown');
  return { defaults, company, inventoryEnabled, multiGodown, today: await repo.today(ctx.client) };
}

async function assertFeature(ctx: PurchaseCtx, spec: PurchaseTypeSpec): Promise<void> {
  if (spec.feature && !(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, spec.feature))) {
    throw new AppError('PURCHASE_FEATURE_DISABLED', { feature: spec.feature });
  }
}

async function loadSupplier(ctx: PurchaseCtx, supplierId: string): Promise<Awaited<ReturnType<typeof mastersService.getParty>>> {
  let party;
  try {
    party = await mastersService.getParty(ctx.client, ctx.companyId, supplierId);
  } catch (err) {
    if (err instanceof AppError && err.reason === 'MASTERS_PARTY_NOT_FOUND') throw new AppError('PURCHASE_SUPPLIER_INVALID');
    throw err;
  }
  if (party.status !== 'active' || (party.partyType !== 'supplier' && party.partyType !== 'both')) throw new AppError('PURCHASE_SUPPLIER_INVALID');
  return party;
}

const addressOf = (p: { addressLine1: string | null; addressLine2: string | null; city: string | null; pincode: string | null }): string | null => {
  const text = [p.addressLine1, p.addressLine2, p.city, p.pincode].filter((x): x is string => !!x).join(', ');
  return text ? text.slice(0, 500) : null;
};

/** The financial year row that contains `date`, or null when no row exists yet (T-1401 D2). */
export async function financialYearIdOf(ctx: PurchaseCtx, date: string): Promise<string | null> {
  const years = await accountingService.listFinancialYears(ctx);
  return years.find((y) => y.startDate <= date && date <= y.endDate)?.id ?? null;
}

/** T-1401 D11: an expense ledger, or an asset ledger that is not cash/bank, a party control or a tax ledger (fixed assets). */
function isPurchaseLedgerUsable(ledger: mastersService.PostingLedger | undefined): boolean {
  if (!ledger || ledger.status !== 'active' || ledger.groupStatus !== 'active') return false;
  if (ledger.isPartyControl || ledger.inDutiesTaxes || ledger.isCashOrBank) return false;
  return ledger.nature === 'expense' || ledger.nature === 'asset';
}

// -------------------------------------------------------------------- prepare

export interface Prepared {
  header: repo.HeaderWrite;
  lines: repo.LineWrite[];
}

/**
 * D2: resolve (supplier, items, tax rates, godowns, ledger), snapshot, fill defaults (D3) and
 * compute. The body carries inputs only; every amount stored here is the server's.
 */
export async function prepare(ctx: PurchaseCtx, spec: PurchaseTypeSpec, body: PurchaseBody, env: Environment): Promise<Prepared> {
  await assertFeature(ctx, spec);
  if (!env.company.stateCode && !body.placeOfSupply) throw new AppError('PURCHASE_COMPANY_STATE_REQUIRED');
  if (body.lines.length < 1 || body.lines.length > PURCHASE_MAX_LINES) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { lines: [{ code: body.lines.length < 1 ? 'TOO_FEW' : 'TOO_MANY' }] } });
  }

  const supplier = await loadSupplier(ctx, body.supplierId);
  const placeOfSupply = body.placeOfSupply ?? env.company.stateCode!;
  if (!PLACE_OF_SUPPLY_CODES.includes(placeOfSupply)) throw new AppError('PURCHASE_PLACE_OF_SUPPLY_INVALID', { code: placeOfSupply });
  const pricesIncludeTax = body.pricesIncludeTax ?? env.defaults.taxInclusivePricing;
  const roundOffEnabled = body.roundOffEnabled ?? env.defaults.roundOff.enabled;

  // Supplier bill identity (T-1401 D2): number, date (defaults to the books date, never after it), key and financial year.
  let supplierBillNumber: string | null = null;
  let supplierBillKey: string | null = null;
  let supplierBillDate: string | null = null;
  let supplierBillFyId: string | null = null;
  let supplierBillTotal: string | null = null;
  if (spec.headerFields.supplierBill) {
    supplierBillNumber = body.supplierBillNumber?.trim() ? body.supplierBillNumber.trim() : null;
    supplierBillKey = supplierBillNumber ? supplierBillKeyOf(supplierBillNumber) : null;
    supplierBillDate = body.supplierBillDate ?? body.date;
    if (supplierBillDate > body.date) throw new AppError('PURCHASE_SUPPLIER_BILL_DATE_INVALID');
    supplierBillFyId = supplierBillKey ? await financialYearIdOf(ctx, supplierBillDate) : null;
    supplierBillTotal = body.supplierBillTotal ? new Decimal(body.supplierBillTotal).toFixed(2) : null;
  }

  // dueDate (bills): the given one, else supplierBillDate + credit days (or the company's default terms).
  let dueDate: string | null = null;
  if (spec.headerFields.dueDate) {
    dueDate = body.dueDate ?? addDaysIso(supplierBillDate ?? body.date, supplier.creditDays ?? env.defaults.defaultPaymentTermsDays);
    if (dueDate < (supplierBillDate ?? body.date)) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { dueDate: [{ code: 'DATE_RANGE_INVALID' }] } });
  }

  // The purchase ledger: the given one (an active expense or fixed asset ledger), else the `purchase` default.
  let purchaseLedgerId: string | null = null;
  if (spec.headerFields.purchaseLedger) {
    if (body.purchaseLedgerId) {
      const [ledger] = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [body.purchaseLedgerId]);
      if (!isPurchaseLedgerUsable(ledger)) throw new AppError('PURCHASE_LEDGER_INVALID');
      purchaseLedgerId = ledger!.id;
    } else {
      purchaseLedgerId = (await accountingService.resolveLedgerDefaults(ctx, ['purchase'])).purchase.id;
    }
  }

  // Godowns: with inventory on, the header carries the default godown unless one is given.
  const godownRefs = new Map<string, { id: string; name: string; isDefault: boolean; status: 'active' | 'inactive' }>();
  const wantedGodowns = [body.godownId, ...body.lines.map((l) => l.godownId)].filter((x): x is string => !!x);
  for (const g of await inventoryService.getGodownsByIds(ctx, wantedGodowns)) godownRefs.set(g.id, g);
  const defaultGodown = env.inventoryEnabled ? await inventoryService.getDefaultGodown(ctx) : null;
  if (defaultGodown) godownRefs.set(defaultGodown.id, defaultGodown);
  const checkGodown = (id: string, lineNo: number): void => {
    const g = godownRefs.get(id);
    if (!g || g.status !== 'active' || (!env.multiGodown && !g.isDefault)) throw new AppError('PURCHASE_GODOWN_INVALID', { lineNo });
  };
  let headerGodown: string | null = null;
  if (env.inventoryEnabled) {
    headerGodown = body.godownId ?? defaultGodown?.id ?? null;
    if (headerGodown) checkGodown(headerGodown, 0);
  } else if (body.godownId) {
    throw new AppError('PURCHASE_GODOWN_INVALID', { lineNo: 0 });
  }

  // Items and tax rates, batched.
  const items = new Map((await mastersService.getItemsByIds(ctx.client, ctx.companyId, body.lines.map((l) => l.itemId))).map((i) => [i.id, i]));
  const rateIds = body.lines.map((l) => l.taxRateId ?? items.get(l.itemId)?.taxRateId).filter((x): x is string => !!x);
  const rates = new Map((await mastersService.getTaxRatesByIds(ctx.client, ctx.companyId, rateIds)).map((r) => [r.id, r]));

  const sources = await resolveSources(
    ctx,
    spec.docType,
    body.supplierId,
    body.lines.map((l, i) => ({ lineNo: i + 1, sourceLineId: l.sourceLineId, itemId: l.itemId })),
  );

  // Batches belong to goods that move with this document, so an order keeps none.
  // T-6602: the unit each line is in. T-6603: free goods move with the line and are never charged.
  const units = body.lines.map((l, i) => {
    const item = items.get(l.itemId);
    if (!item) throw new AppError('PURCHASE_ITEM_INVALID', { lineNo: i + 1 });
    const unit = resolveLineUnit(l.unit, item, l.sourceLineId ? sources.get(l.sourceLineId) : undefined);
    if (!unit) throw new AppError('PURCHASE_UNIT_INVALID', { lineNo: i + 1, unit: l.unit ?? '' });
    return { ...unit, freeQuantity: fixed4(l.freeQuantity ?? '0') };
  });
  const stockQuantities = body.lines.map((l, i) => stockQuantityOf({ quantity: l.quantity, ...units[i]! }));
  const tooSmall = stockQuantities.findIndex((q) => q.isZero());
  if (tooSmall >= 0) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { [`lines.${tooSmall}.quantity`]: [{ code: 'TOO_SMALL' }] } });
  const lots = spec.stock ? await inventoryService.cleanLots(ctx, body.lines.map((l, i) => ({ itemId: l.itemId, quantity: stockQuantities[i]!.toFixed(4), lots: l.lots }))) : [];
  const taxInputs: PurchaseLineInput[] = [];
  const lineBases = body.lines.map((l, i) => {
    const lineNo = i + 1;
    const item = items.get(l.itemId);
    if (!item || item.status !== 'active') throw new AppError('PURCHASE_ITEM_INVALID', { lineNo });
    const taxRateId = l.taxRateId ?? item.taxRateId;
    if (!taxRateId) throw new AppError('PURCHASE_TAX_RATE_REQUIRED', { lineNo });
    const rate = rates.get(taxRateId);
    if (!rate || rate.status !== 'active') throw new AppError('PURCHASE_TAX_RATE_INVALID', { lineNo });
    const hsnCode = l.hsnCode ?? item.hsnCode;
    if (item.itemType === 'goods' && !hsnCode) throw new AppError('PURCHASE_HSN_REQUIRED', { lineNo });
    if (l.godownId && !l.sourceLineId) checkGodown(l.godownId, lineNo);
    const source = l.sourceLineId ? sources.get(l.sourceLineId) : undefined;
    const reverseCharge = l.reverseCharge ?? false;
    const itcEligibility = l.itcEligibility ?? 'eligible';
    taxInputs.push({
      kind: 'quantity',
      quantity: fixed4(l.quantity),
      rate: fixed4(l.rate),
      discount: l.discount ? { kind: l.discount.kind, value: fixed4(l.discount.value) } : null,
      taxRate: rate.rate,
      cessRate: rate.cessRate,
      reverseCharge,
      itcEligibility,
      itemType: item.itemType,
    });
    return { l, lineNo, item, rate, hsnCode, source, reverseCharge, itcEligibility };
  });

  const computed = computeForSave(
    {
      supplierStateCode: supplier.stateCode,
      placeOfSupply,
      pricesIncludeTax,
      roundOff: roundOffEnabled,
      supplierRegistered: !!supplier.gstin,
      recipientRegistered: !!env.company.gstin,
    },
    taxInputs,
  );

  const lines: repo.LineWrite[] = lineBases.map((b, i) => {
    const r = computed.lines[i]!;
    return {
      lineNo: b.lineNo,
      lineKind: 'quantity',
      itemId: b.item.id,
      itemName: b.item.name,
      itemType: b.item.itemType,
      description: b.l.description?.length ? b.l.description : null,
      hsnCode: b.hsnCode ?? null,
      unit: units[i]!.unit,
      unitFactor: units[i]!.unitFactor,
      // A line taken from a source carries no godown (D9); service lines never have one.
      godownId: b.item.itemType === 'goods' && !b.l.sourceLineId ? (b.l.godownId ?? null) : null,
      quantity: fixed4(b.l.quantity),
      freeQuantity: units[i]!.freeQuantity,
      rate: fixed4(b.l.rate),
      discountKind: b.l.discount?.kind ?? null,
      discountValue: b.l.discount ? fixed4(b.l.discount.value) : null,
      grossAmount: r.grossAmount,
      discountAmount: r.discountAmount,
      taxableAmount: r.taxableAmount,
      taxRateId: b.rate.id,
      // The applied rates (T-1401 D3, D5): 0 for an unregistered supplier's non-RCM line.
      taxRate: new Decimal(r.appliedTaxRate).toFixed(4),
      cessRate: new Decimal(r.appliedCessRate).toFixed(4),
      cgstRate: new Decimal(r.cgstRate).toFixed(4),
      sgstRate: new Decimal(r.sgstRate).toFixed(4),
      igstRate: new Decimal(r.igstRate).toFixed(4),
      cgstAmount: r.cgstAmount,
      sgstAmount: r.sgstAmount,
      igstAmount: r.igstAmount,
      cessAmount: r.cessAmount,
      reverseCharge: b.reverseCharge,
      itcEligibility: b.itcEligibility,
      itcAmount: r.itcAmount,
      costTaxAmount: r.costTaxAmount,
      // Per unit of stock: a box is many pieces, and free goods bring the cost of each one down.
      stockUnitCost: r.stockUnitCost === null ? null : new Decimal(r.taxableAmount).plus(r.costTaxAmount).div(stockQuantities[i]!).toFixed(4),
      // The document value of the line: taxable plus all tax (the schema CHECK), whoever pays the tax.
      lineTotal: new Decimal(r.taxableAmount).plus(r.cgstAmount).plus(r.sgstAmount).plus(r.igstAmount).plus(r.cessAmount).toFixed(2),
      sourceDocumentId: b.source?.documentId ?? null,
      sourceLineId: b.l.sourceLineId ?? null,
      lots: lots[i] ?? [],
    };
  });

  const t = computed.totals;
  const header: repo.HeaderWrite = {
    date: body.date,
    dueDate,
    expectedDate: spec.headerFields.orderFields ? (body.expectedDate ?? null) : null,
    supplierId: supplier.id,
    supplierName: supplier.name,
    supplierGstin: supplier.gstin,
    supplierStateCode: supplier.stateCode,
    supplierAddress: addressOf(supplier),
    supplierBillNumber,
    supplierBillKey,
    supplierBillDate,
    supplierBillFyId,
    supplierBillTotal,
    recipientGstin: env.company.gstin,
    recipientStateCode: env.company.stateCode,
    placeOfSupply,
    taxRegime: computed.regime,
    pricesIncludeTax,
    roundOffEnabled,
    purchaseLedgerId,
    godownId: headerGodown,
    supplierReference: body.supplierReference || null,
    notes: narrationFor(await settingsService.getEntryRules(ctx.client, ctx.companyId, spec.docType), body.notes, { party: supplier.name, reference: supplierBillNumber, date: body.date }),
    terms: spec.headerFields.orderFields ? (body.terms || null) : null,
    grossTotal: t.grossTotal,
    discountTotal: t.discountTotal,
    taxableTotal: t.taxableTotal,
    cgstTotal: t.cgstTotal,
    sgstTotal: t.sgstTotal,
    igstTotal: t.igstTotal,
    cessTotal: t.cessTotal,
    rcmTaxTotal: t.rcmTaxTotal,
    itcTotal: t.itcTotal,
    costTaxTotal: t.costTaxTotal,
    roundOff: t.roundOff,
    grandTotal: t.grandTotal,
  };
  return { header, lines };
}

// ---------------------------------------------------------------------- audit

type AuditStep = 'created' | 'updated' | 'issued' | 'posted' | 'discarded' | 'voided' | 'closed' | 'reopened';
const AUDIT: Record<AuditStep, string> = {
  created: AUDIT_ACTIONS.PURCHASE_DOCUMENT_CREATED,
  updated: AUDIT_ACTIONS.PURCHASE_DOCUMENT_UPDATED,
  issued: AUDIT_ACTIONS.PURCHASE_DOCUMENT_ISSUED,
  posted: AUDIT_ACTIONS.PURCHASE_DOCUMENT_POSTED,
  discarded: AUDIT_ACTIONS.PURCHASE_DOCUMENT_DISCARDED,
  voided: AUDIT_ACTIONS.PURCHASE_DOCUMENT_VOIDED,
  closed: AUDIT_ACTIONS.PURCHASE_DOCUMENT_CLOSED,
  reopened: AUDIT_ACTIONS.PURCHASE_DOCUMENT_REOPENED,
};

/** Summaries carry type, number, date, supplier id, totals and line count: never line detail, notes or addresses. */
export async function audit(
  ctx: PurchaseCtx,
  step: AuditStep,
  header: Pick<repo.HeaderRow, 'id' | 'docType' | 'number' | 'date' | 'supplierId' | 'grandTotal'>,
  lineCount: number,
  extra: Record<string, unknown> = {},
): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action: AUDIT[step],
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'purchase_document',
      entityId: header.id,
      summary: { docType: header.docType, number: header.number, date: header.date, supplierId: header.supplierId, grandTotal: header.grandTotal, lineCount, ...extra },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
}

// ------------------------------------------------------------- lock and checks

/** `FOR UPDATE` on the header; a missing document, or one of another type, is not found. */
export async function lockDocument(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string): Promise<repo.HeaderRow> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id, true);
  if (!header || header.docType !== spec.docType) throw new AppError('PURCHASE_DOCUMENT_NOT_FOUND');
  return header;
}

export function assertState(header: repo.HeaderRow, allowed: repo.HeaderRow['status'], action: string, expectedVersion?: number): void {
  if (header.status !== allowed) throw new AppError('PURCHASE_DOCUMENT_STATE_INVALID', { status: header.status, action });
  if (expectedVersion !== undefined && header.version !== expectedVersion) {
    throw new AppError('PURCHASE_VERSION_CONFLICT', { expected: expectedVersion, current: header.version });
  }
}

// ---------------------------------------------------------------------- writes

/**
 * Creates a draft. `idempotency` makes the call replay-safe: the same key and body returns the
 * earlier document (`replayed: true`), the same key with other content is
 * `PURCHASE_IDEMPOTENCY_MISMATCH`.
 */
export async function createDraft(
  ctx: PurchaseCtx,
  spec: PurchaseTypeSpec,
  body: PurchaseBody,
  opts: { idempotency?: { key: string; hash: string } | undefined } = {},
): Promise<{ id: string; replayed: boolean }> {
  if (opts.idempotency) {
    await repo.lockIdempotencyKey(ctx.client, ctx.companyId, opts.idempotency.key);
    const earlier = await repo.findByIdempotencyKey(ctx.client, ctx.companyId, opts.idempotency.key);
    if (earlier) {
      if (earlier.idempotencyHash !== opts.idempotency.hash || earlier.docType !== spec.docType) throw new AppError('PURCHASE_IDEMPOTENCY_MISMATCH');
      return { id: earlier.id, replayed: true };
    }
  }
  const env = await loadEnvironment(ctx);
  const { header, lines } = await prepare(ctx, spec, body, env);
  const id = await repo.insertHeader(ctx.client, ctx.companyId, {
    ...header,
    docType: spec.docType,
    createdBy: ctx.actor.userId,
    ...(opts.idempotency ? { idempotencyKey: opts.idempotency.key, idempotencyHash: opts.idempotency.hash } : {}),
  });
  await repo.insertLines(ctx.client, ctx.companyId, id, lines);
  await audit(ctx, 'created', { id, docType: spec.docType, number: null, date: body.date, supplierId: body.supplierId, grandTotal: header.grandTotal ?? '0.00' }, lines.length);
  return { id, replayed: false };
}

/** Replaces every line (D1). Only a draft, and only at the version the caller saw. */
export async function updateDraft(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string, body: PurchaseBody, expectedVersion: number): Promise<void> {
  const current = await lockDocument(ctx, spec, id);
  assertState(current, 'draft', 'edited', expectedVersion);
  const env = await loadEnvironment(ctx);
  const { header, lines } = await prepare(ctx, spec, body, env);
  await repo.deleteLines(ctx.client, ctx.companyId, id);
  await repo.insertLines(ctx.client, ctx.companyId, id, lines);
  await repo.updateHeader(ctx.client, ctx.companyId, id, header, ctx.actor.userId);
  await audit(ctx, 'updated', { id, docType: spec.docType, number: current.number, date: body.date, supplierId: body.supplierId, grandTotal: header.grandTotal ?? '0.00' }, lines.length, {
    previousDate: current.date,
  });
}

/** Discards an unnumbered draft. A numbered document is voided, never discarded. */
export async function discardDraft(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string, expectedVersion: number): Promise<void> {
  const current = await lockDocument(ctx, spec, id);
  assertState(current, 'draft', 'discarded', expectedVersion);
  if (current.number !== null) throw new AppError('PURCHASE_DOCUMENT_STATE_INVALID', { status: 'numbered', action: 'discarded' });
  await repo.markDiscarded(ctx.client, ctx.companyId, id, ctx.actor.userId);
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  await audit(ctx, 'discarded', current, lines.length);
}

/** Allocates the number from the type's series in the financial year of the date, unless the document already has one. */
export async function allocateNumber(
  ctx: PurchaseCtx,
  spec: PurchaseTypeSpec,
  header: repo.HeaderRow,
  fy: { id: string; token: string },
): Promise<{ number: string; seriesKey: string; seq: number }> {
  if (header.number !== null && header.seriesKey !== null && header.seriesSeq !== null) {
    return { number: header.number, seriesKey: header.seriesKey, seq: Number(header.seriesSeq) };
  }
  return numberingService.allocate(ctx.client, { companyId: ctx.companyId, financialYearId: fy.id, fyToken: fy.token, seriesKey: spec.seriesKey });
}

// -------------------------------------------------------------------- validate

/** D7: the movement lines a posting would write: goods quantity lines, from the line's godown or the header's. */
export async function stockLinesOf(
  ctx: PurchaseCtx,
  spec: PurchaseTypeSpec,
  header: repo.HeaderRow,
  lines: repo.LineRow[],
): Promise<Array<{ itemId: string; godownId: string; direction: 'in' | 'out'; kind: 'purchase_in' | 'purchase_return_out'; quantity: string; unitCost?: string; sourceLineId: string; lots: LotPickView[] }>> {
  if (!spec.stock) return [];
  const fallback = header.godownId ?? (await inventoryService.getDefaultGodown(ctx))?.id ?? null;
  const out = [];
  for (const l of lines) {
    if (l.itemType !== 'goods' || l.stockQuantity === null) continue;
    const godownId = l.godownId ?? fallback;
    if (!godownId) throw new AppError('PURCHASE_GODOWN_INVALID', { lineNo: l.lineNo });
    out.push({
      itemId: l.itemId,
      godownId,
      direction: spec.stock.direction,
      kind: spec.stock.kind,
      quantity: l.stockQuantity,
      // An inflow carries the bill's cost (T-1401 D9); an outflow is valued by the engine (Q-PUR-13 A).
      ...(spec.stock.direction === 'in' && l.stockUnitCost !== null ? { unitCost: l.stockUnitCost } : {}),
      sourceLineId: l.id,
      lots: l.lots,
    });
  }
  return out;
}

const toIssue = (err: AppError): PurchaseIssue => {
  const lineNo = typeof err.params?.lineNo === 'number' ? err.params.lineNo : undefined;
  return { code: err.reason, ...(err.params ? { params: err.params } : {}), ...(lineNo !== undefined ? { lineNo } : {}) };
};

/**
 * D4: the one validation (read-only), reused by the detail, by post, issue and submit. `mode:
 * 'post'` makes an over-conversion and a posted duplicate supplier bill blocking; on a draft they
 * are warnings. Warnings never block (Q-INV-05 A, Q-ACC-08 A).
 */
export async function validate(
  ctx: PurchaseCtx,
  spec: PurchaseTypeSpec,
  header: repo.HeaderRow,
  lines: repo.LineRow[],
  mode: 'draft' | 'post',
  env?: Environment,
): Promise<PurchaseIssues> {
  const e = env ?? (await loadEnvironment(ctx));
  const blocking: PurchaseIssue[] = [];
  const warnings: PurchaseIssue[] = [];
  const guard = async (fn: () => Promise<void> | void): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      if (err instanceof AppError) blocking.push(toIssue(err));
      else throw err;
    }
  };

  if (lines.length < 1 || lines.length > PURCHASE_MAX_LINES) blocking.push({ code: 'REQUEST_VALIDATION_FAILED' });
  if (!e.company.stateCode) blocking.push({ code: 'PURCHASE_COMPANY_STATE_REQUIRED' });
  await guard(async () => {
    await accountingService.assertDocumentDate(ctx, header.date, { dryRun: true });
  });

  // Supplier: active and a supplier; its control ledger usable for a posting type.
  await guard(async () => {
    await loadSupplier(ctx, header.supplierId);
  });
  if (!PLACE_OF_SUPPLY_CODES.includes(header.placeOfSupply)) blocking.push({ code: 'PURCHASE_PLACE_OF_SUPPLY_INVALID', params: { code: header.placeOfSupply } });

  // Items, tax rates and HSN.
  const items = new Map((await mastersService.getItemsByIds(ctx.client, ctx.companyId, lines.map((l) => l.itemId))).map((i) => [i.id, i]));
  const rates = new Map((await mastersService.getTaxRatesByIds(ctx.client, ctx.companyId, lines.map((l) => l.taxRateId))).map((r) => [r.id, r]));
  // A debit note copies item and tax rate from the posted bill, so a later deactivation does not block a return (T-1405).
  const copiesBill = spec.docType === 'debit_note';
  for (const l of lines) {
    const item = items.get(l.itemId);
    if (!copiesBill && (!item || item.status !== 'active')) blocking.push({ code: 'PURCHASE_ITEM_INVALID', params: { lineNo: l.lineNo }, lineNo: l.lineNo });
    const rate = rates.get(l.taxRateId);
    if (!copiesBill && (!rate || rate.status !== 'active')) blocking.push({ code: 'PURCHASE_TAX_RATE_INVALID', params: { lineNo: l.lineNo }, lineNo: l.lineNo });
    if (l.itemType === 'goods' && !l.hsnCode) blocking.push({ code: 'PURCHASE_HSN_REQUIRED', params: { lineNo: l.lineNo }, lineNo: l.lineNo });
    // T-1401 D6: reverse charge is the recipient's own liability, so it needs the company's GSTIN (as snapshotted at save).
    if (l.reverseCharge && !header.recipientGstin) blocking.push({ code: 'PURCHASE_RCM_REQUIRES_GSTIN', params: { lineNo: l.lineNo }, lineNo: l.lineNo });
  }

  const grand = new Decimal(header.grandTotal);
  if (spec.requiresPositiveTotal && !grand.gt(ZERO)) blocking.push({ code: 'PURCHASE_TOTAL_ZERO' });
  if (spec.direction && !new Decimal(header.roundOff).isZero() && !e.defaults.roundOff.ledger) {
    blocking.push({ code: 'PURCHASE_ROUND_OFF_LEDGER_MISSING' });
  }

  if (header.purchaseLedgerId) {
    const [ledger] = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [header.purchaseLedgerId]);
    if (!isPurchaseLedgerUsable(ledger)) blocking.push({ code: 'PURCHASE_LEDGER_INVALID' });
  }

  // Supplier bill identity and the duplicate guard (Q-PUR-06 A).
  if (spec.headerFields.supplierBill) {
    if (!header.supplierBillNumber || !header.supplierBillKey) blocking.push({ code: 'PURCHASE_SUPPLIER_BILL_NUMBER_REQUIRED' });
    if (header.supplierBillDate && header.supplierBillDate > header.date) blocking.push({ code: 'PURCHASE_SUPPLIER_BILL_DATE_INVALID' });
    if (header.supplierBillKey && header.supplierBillDate) {
      const fyId = await financialYearIdOf(ctx, header.supplierBillDate);
      const base = { supplierId: header.supplierId, fyId, key: header.supplierBillKey, excludeId: header.id };
      const posted = await repo.findDuplicateBills(ctx.client, ctx.companyId, { ...base, statuses: ['posted'] });
      for (const d of posted) {
        const issue: PurchaseIssue = { code: 'PURCHASE_SUPPLIER_BILL_DUPLICATE', params: { documentId: d.id, billId: d.id, supplierBillNumber: header.supplierBillNumber ?? '', number: d.number ?? '' } };
        (mode === 'post' ? blocking : warnings).push(issue);
      }
      const live = await repo.findDuplicateBills(ctx.client, ctx.companyId, { ...base, statuses: ['draft'] });
      for (const d of live) warnings.push({ code: 'PURCHASE_SUPPLIER_BILL_DUPLICATE', params: { documentId: d.id, billId: d.id, supplierBillNumber: header.supplierBillNumber ?? '', number: d.number ?? '' } });
    }
    // Q-PUR-12 A: the total printed on the bill is only compared, never posted.
    if (header.supplierBillTotal !== null && !new Decimal(header.supplierBillTotal).eq(grand)) {
      warnings.push({ code: 'PURCHASE_TOTAL_MISMATCH', params: { expected: new Decimal(header.supplierBillTotal).toFixed(2), computed: grand.toFixed(2) } });
    }
  }

  // Conversion remaining quantities: blocking when posting or issuing, a warning on a draft.
  // A debit note's lines point at bill lines; its own remaining check (T-1405) replaces this one.
  if (spec.docType !== 'debit_note') {
    const conv = await conversionIssues(ctx, header.id, lines.map((l) => ({ lineNo: l.lineNo, quantity: l.quantity, sourceLineId: l.sourceLineId })), { finalOnly: mode === 'post' });
    (mode === 'post' ? blocking : warnings).push(...conv);
  }

  if (spec.validate) {
    const extra = await spec.validate(ctx, header, mode);
    blocking.push(...extra.blocking);
    warnings.push(...extra.warnings);
  }

  const rules = await settingsService.getEntryRules(ctx.client, ctx.companyId, spec.docType);
  const issues = { blocking, warnings };
  checkRequired(rules, issues, { narration: header.notes });
  if (rules.priceChange !== 'allow' && !copiesBill) {
    for (const l of lines) {
      const usual = items.get(l.itemId)?.purchaseRate;
      // A line taken from an order keeps the rate agreed there.
      if (l.sourceLineId || !l.rate || !usual || new Decimal(usual).isZero() || new Decimal(lineRateInUnit(usual, '1', l.unitFactor)).eq(l.rate)) continue;
      report(rules.priceChange, issues, { code: 'ENTRY_PRICE_CHANGED', params: { lineNo: l.lineNo }, lineNo: l.lineNo });
    }
  }

  // ---- warnings
  if (header.date > e.today) warnings.push({ code: 'DATE_IN_FUTURE', params: { date: header.date, today: e.today } });
  if (header.supplierGstin && header.supplierGstin.slice(0, 2) !== header.supplierStateCode) {
    warnings.push({ code: 'PURCHASE_GSTIN_STATE_MISMATCH', params: { gstinState: header.supplierGstin.slice(0, 2), stateCode: header.supplierStateCode } });
  }

  // Stock: what posting would write, previewed for a negative-stock warning (an outflow can push stock below zero; an
  // inflow cannot) and for batches or serial numbers that need attention.
  if (spec.stock && e.inventoryEnabled && blocking.length === 0 && (spec.stock.direction === 'out' || (await inventoryService.lotsEnabled(ctx)))) {
    await guard(async () => {
      // Goods of an order may come in with their own receipt, which has the batches.
      const receivedApart = spec.stock?.direction === 'in' && (await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'procurement'));
      const movement = await stockLinesOf(ctx, spec, header, receivedApart ? lines.filter((l) => !l.sourceDocumentId) : lines);
      if (movement.length === 0) return;
      const preview = await inventoryService.previewMovements(ctx, { module: 'purchase', type: spec.reviewType, id: header.id }, { date: header.date, lines: movement });
      if (preview.lotError && mode === 'post') throw preview.lotError;
      for (const w of preview.warnings) {
        const item = lines.find((l) => l.itemId === w.params['itemId'])?.itemName ?? '';
        if (w.code !== 'STOCK_GOES_NEGATIVE') warnings.push({ code: w.code, params: w.params });
        else report(rules.negativeStock, issues, { code: w.code, params: w.params }, { code: 'ENTRY_STOCK_SHORT', params: { item, quantity: String(w.params['quantity'] ?? '') } });
      }
    });
  }
  return { blocking, warnings };
}

/** What the item cost before, on this supplier's bills and on anyone's (T-6503). */
export async function priceHistory(ctx: PurchaseCtx, query: PriceHistoryQuery): Promise<PriceHistoryResponse> {
  const rows = await repo.listPrices(ctx.client, ctx.companyId, query.itemId, null, PRICE_HISTORY_ROWS);
  const last = query.partyId ? (await repo.listPrices(ctx.client, ctx.companyId, query.itemId, query.partyId, 1))[0] ?? null : null;
  return { last, rows };
}

/** Rethrows the first blocking issue as its typed error (post, issue and submit refuse with the reason). */
export function throwFirstBlocking(issues: PurchaseIssues): void {
  const first = issues.blocking[0];
  if (!first) return;
  throw new AppError(first.code as never, (first.params ?? {}) as never);
}

// ------------------------------------------------------------- voucher preview

/** The ledgers a posting of this document uses (D6). Resolves the logical defaults, provisioning a missing one in the caller's transaction. */
export async function ledgersFor(ctx: PurchaseCtx, header: repo.HeaderRow, lines: repo.LineRow[], env: Environment): Promise<PurchaseVoucherLedgers> {
  const [target] = await mastersService.getPartyPostingTargets(ctx.client, ctx.companyId, [header.supplierId]);
  if (!target || target.status !== 'active' || !target.ledgerId || !target.ledgerActive) throw new AppError('PURCHASE_SUPPLIER_INVALID');
  if (!header.purchaseLedgerId) throw new AppError('PURCHASE_LEDGER_INVALID');
  const { itc, rcm } = purchaseTaxComponents(lines);
  const wanted: string[] = [];
  if (itc.cgst.gt(0)) wanted.push('input_cgst');
  if (itc.sgst.gt(0)) wanted.push('input_sgst');
  if (itc.igst.gt(0)) wanted.push('input_igst');
  if (itc.cess.gt(0)) wanted.push('input_cess');
  if (rcm.cgst.gt(0)) wanted.push('rcm_cgst_payable');
  if (rcm.sgst.gt(0)) wanted.push('rcm_sgst_payable');
  if (rcm.igst.gt(0)) wanted.push('rcm_igst_payable');
  if (rcm.cess.gt(0)) wanted.push('rcm_cess_payable');
  const resolved = (await accountingService.resolveLedgerDefaults(ctx, wanted as never)) as unknown as Record<string, { id: string } | undefined>;
  return {
    supplier: target.ledgerId,
    purchase: header.purchaseLedgerId,
    inputCgst: resolved.input_cgst?.id ?? '',
    inputSgst: resolved.input_sgst?.id ?? '',
    inputIgst: resolved.input_igst?.id ?? '',
    inputCess: resolved.input_cess?.id ?? '',
    rcmCgstPayable: resolved.rcm_cgst_payable?.id ?? '',
    rcmSgstPayable: resolved.rcm_sgst_payable?.id ?? '',
    rcmIgstPayable: resolved.rcm_igst_payable?.id ?? '',
    rcmCessPayable: resolved.rcm_cess_payable?.id ?? '',
    roundOff: env.defaults.roundOff.ledger?.id ?? null,
  };
}

export function voucherFor(header: repo.HeaderRow, lines: repo.LineRow[], ledgers: PurchaseVoucherLedgers, direction: PurchaseDirection) {
  try {
    return buildPurchaseVoucher(header, lines, ledgers, direction);
  } catch (err) {
    if (err instanceof PurchaseVoucherBuildError) throw new AppError('PURCHASE_ROUND_OFF_LEDGER_MISSING');
    throw err;
  }
}

export async function previewOf(ctx: PurchaseCtx, spec: PurchaseTypeSpec, header: repo.HeaderRow, lines: repo.LineRow[], env: Environment): Promise<VoucherPreview | null> {
  if (!spec.direction) return null;
  try {
    const ledgers = await ledgersFor(ctx, header, lines, env);
    const voucher = voucherFor(header, lines, ledgers, spec.direction);
    const info = new Map((await mastersService.listReportLedgers(ctx.client, ctx.companyId, voucher.lines.map((l) => l.ledgerId))).map((l) => [l.id, l]));
    const totalDebit = voucher.lines.reduce((s, l) => s.plus(l.debit), ZERO);
    const totalCredit = voucher.lines.reduce((s, l) => s.plus(l.credit), ZERO);
    return {
      type: voucher.type,
      date: voucher.date,
      narration: null,
      lines: voucher.lines.map((l) => ({
        ledgerId: l.ledgerId,
        ledgerName: info.get(l.ledgerId)?.name ?? '',
        groupName: info.get(l.ledgerId)?.groupName ?? '',
        debit: l.debit,
        credit: l.credit,
        narration: null,
      })),
      totalDebit: totalDebit.toFixed(2),
      totalCredit: totalCredit.toFixed(2),
      balanced: totalDebit.eq(totalCredit),
    };
  } catch (err) {
    if (err instanceof AppError) return null; // a preview that cannot be built is simply absent
    throw err;
  }
}

// ------------------------------------------------------------------------ views

async function summaries(ctx: PurchaseCtx, spec: PurchaseTypeSpec, headers: repo.HeaderRow[]): Promise<PurchaseDocumentSummary[]> {
  const ids = headers.map((h) => h.id);
  const names = await repo.listUserNames(ctx.client, headers.map((h) => h.createdBy));
  const heads = await reviewService.getReviewHeads(ctx.client, ctx.companyId, spec.reviewType, ids);
  const derived = spec.docType === 'purchase_order' ? await ordersRepo.derivedStatuses(ctx.client, ctx.companyId, ids) : new Map<string, string>();
  const attachmentCounts = new Map<string, number>();
  for (const a of await repo.listAttachments(ctx.client, ctx.companyId, ids)) attachmentCounts.set(a.documentId, (attachmentCounts.get(a.documentId) ?? 0) + 1);
  return headers.map((h) => ({
    id: h.id,
    docType: h.docType,
    number: h.number,
    date: h.date,
    status: h.status,
    supplier: { id: h.supplierId, name: h.supplierName },
    supplierBillNumber: h.supplierBillNumber,
    supplierBillDate: h.supplierBillDate,
    placeOfSupply: h.placeOfSupply,
    grandTotal: h.grandTotal,
    dueDate: h.dueDate,
    expectedDate: h.expectedDate,
    attachmentCount: attachmentCounts.get(h.id) ?? 0,
    createdBy: { id: h.createdBy, name: names.get(h.createdBy) ?? '' },
    createdAt: h.createdAt,
    issuedAt: h.issuedAt,
    review: heads.get(h.id) ?? null,
    // Fulfilment of an issued purchase order (T-1404 D4); bills and debit notes have none.
    derivedStatus: derived.get(h.id) ?? null,
  }));
}

export async function list(
  ctx: PurchaseCtx,
  spec: PurchaseTypeSpec,
  query: PurchaseDocumentListQuery & {
    derivedStatus?: string | undefined;
    dueFrom?: string | undefined;
    dueTo?: string | undefined;
    overdue?: boolean | undefined;
    kind?: 'return' | 'adjustment' | undefined;
    billId?: string | undefined;
  },
): Promise<Paginated<PurchaseDocumentSummary>> {
  let onlyIds = query.reviewState ? await reviewService.getDocumentIdsByState(ctx.client, ctx.companyId, spec.reviewType, query.reviewState) : undefined;
  if (query.derivedStatus && spec.docType === 'purchase_order') {
    // The derived status is computed, not stored: resolve the matching ids first, then page over them.
    const matching = [...(await ordersRepo.derivedStatuses(ctx.client, ctx.companyId, null))].filter(([, status]) => status === query.derivedStatus).map(([id]) => id);
    onlyIds = onlyIds ? onlyIds.filter((id) => matching.includes(id)) : matching;
  }
  if (query.overdue && spec.docType === 'purchase_bill') {
    // Whether it is paid is known to banking, so the due date alone is not enough.
    const overdue = new Set(await bankingSettlement.listOverdueIds(ctx, 'purchase_bill'));
    onlyIds = onlyIds ? onlyIds.filter((id) => overdue.has(id)) : [...overdue];
  }
  const { rows, total } = await repo.listHeaders(ctx.client, ctx.companyId, {
    docType: spec.docType,
    status: query.status,
    supplierId: query.supplierId,
    from: query.from,
    to: query.to,
    dueFrom: query.dueFrom,
    dueTo: query.dueTo,
    overdue: query.overdue,
    kind: query.kind,
    billId: query.billId,
    search: query.search,
    onlyIds,
    sort: query.sort,
    order: query.order,
    page: query.page,
    pageSize: query.pageSize,
  });
  return { data: await summaries(ctx, spec, rows), page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

/**
 * The full detail (D10): a purchase document shows its own rates and amounts, never the item's
 * sale rate, margin or stock valuation. `voucherPreview` is only for a caller holding
 * `purchase.approve` and only while the document is a draft.
 */
export async function getDetail(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string, opts: { issues?: PurchaseIssues } = {}): Promise<PurchaseDocumentDetail> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id);
  if (!header || header.docType !== spec.docType) throw new AppError('PURCHASE_DOCUMENT_NOT_FOUND');
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  const env = await loadEnvironment(ctx);
  const [summary] = await summaries(ctx, spec, [header]);

  const itemInfo = new Map((await mastersService.getItemsByIds(ctx.client, ctx.companyId, lines.map((l) => l.itemId))).map((i) => [i.id, i]));
  const masterRates = new Map((await mastersService.getTaxRatesByIds(ctx.client, ctx.companyId, lines.map((l) => l.taxRateId))).map((r) => [r.id, r]));
  const godowns = new Map(
    (await inventoryService.getGodownsByIds(ctx, [header.godownId, ...lines.map((l) => l.godownId)].filter((x): x is string => !!x))).map((g) => [g.id, g.name]),
  );
  const ledgerNames = header.purchaseLedgerId ? new Map((await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [header.purchaseLedgerId])).map((l) => [l.id, l.name])) : new Map<string, string>();
  const voucherRef = header.voucherId ? (await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.voucherId]))[0] : undefined;
  const consumption = await consumptionByType(ctx.client, ctx.companyId, lines.map((l) => l.id));
  const links = await linksFor(ctx.client, ctx.companyId, id);
  const original = header.originalBillId ? await repo.findHeader(ctx.client, ctx.companyId, header.originalBillId) : null;
  const attachmentRows = await repo.listAttachments(ctx.client, ctx.companyId, [id]);
  const uploaderNames = await repo.listUserNames(ctx.client, attachmentRows.map((a) => a.uploadedBy));

  const issues = opts.issues ?? (header.status === 'draft' ? await validate(ctx, spec, header, lines, 'draft', env) : { blocking: [], warnings: [] });
  const canApprove = ctx.permissions.has('purchase.approve');
  const voucherPreview = canApprove && header.status === 'draft' ? await previewOf(ctx, spec, header, lines, env) : null;

  const lineViews: PurchaseDocumentLineView[] = lines.map((l) => {
    const used = consumption.get(l.id);
    return {
      id: l.id,
      lineNo: l.lineNo,
      lineKind: l.lineKind,
      item: { id: l.itemId, name: l.itemName, code: itemInfo.get(l.itemId)?.code ?? null, unit: l.unit, itemType: l.itemType },
      description: l.description,
      hsnCode: l.hsnCode,
      godown: l.godownId ? { id: l.godownId, name: godowns.get(l.godownId) ?? '' } : null,
      quantity: l.quantity,
      rate: l.rate,
      discount: l.discountKind && l.discountValue !== null ? { kind: l.discountKind, value: l.discountValue } : null,
      grossAmount: l.grossAmount,
      discountAmount: l.discountAmount,
      taxableAmount: l.taxableAmount,
      taxRate: {
        id: l.taxRateId,
        rate: pct(masterRates.get(l.taxRateId)?.rate ?? l.taxRate),
        cessRate: pct(masterRates.get(l.taxRateId)?.cessRate ?? l.cessRate),
        appliedRate: pct(l.taxRate),
        appliedCessRate: pct(l.cessRate),
      },
      cgstRate: l.cgstRate,
      cgstAmount: l.cgstAmount,
      sgstRate: l.sgstRate,
      sgstAmount: l.sgstAmount,
      igstRate: l.igstRate,
      igstAmount: l.igstAmount,
      cessAmount: l.cessAmount,
      reverseCharge: l.reverseCharge,
      itcEligibility: l.itcEligibility,
      itcAmount: l.itcAmount,
      costTaxAmount: l.costTaxAmount,
      stockUnitCost: l.stockUnitCost,
      lineTotal: l.lineTotal,
      lots: l.lots,
      unitFactor: new Decimal(l.unitFactor).toString(),
      stockUnit: itemInfo.get(l.itemId)?.unit ?? l.unit,
      ...(itemInfo.has(l.itemId) ? itemUnitViews(itemInfo.get(l.itemId)!) : {}),
      freeQuantity: l.freeQuantity,
      source: l.sourceDocumentId && l.sourceLineId && l.sourceDocType ? { documentId: l.sourceDocumentId, docType: l.sourceDocType, number: l.sourceNumber, lineId: l.sourceLineId } : null,
      billedQuantity: spec.docType === 'purchase_order' ? (used?.get('purchase_bill')?.quantity ?? ZERO).toFixed(4) : null,
      billedPosted: spec.docType === 'purchase_order' ? (used?.get('purchase_bill')?.postedQuantity ?? ZERO).toFixed(4) : null,
      ...(spec.docType === 'purchase_bill' ? { returnedFree: (used?.get('debit_note')?.free ?? ZERO).toFixed(4) } : {}),
      returnedQuantity: spec.docType === 'purchase_bill' ? (used?.get('debit_note')?.quantity ?? ZERO).toFixed(4) : null,
      debitedTaxable: spec.docType === 'purchase_bill' ? (used?.get('debit_note')?.taxable ?? ZERO).toFixed(2) : null,
    };
  });

  const { itc, rcm } = purchaseTaxComponents(lines);
  return {
    ...summary!,
    version: header.version,
    supplierSnapshot: {
      name: header.supplierName,
      gstin: header.supplierGstin,
      stateCode: header.supplierStateCode,
      address: header.supplierAddress,
      registered: !!header.supplierGstin,
    },
    recipient: { gstin: header.recipientGstin, stateCode: header.recipientStateCode },
    taxRegime: header.taxRegime,
    stateHalfLabel: stateKindOf(header.supplierStateCode) === 'ut' ? 'UTGST' : 'SGST',
    pricesIncludeTax: header.pricesIncludeTax,
    roundOffEnabled: header.roundOffEnabled,
    supplierBillTotal: header.supplierBillTotal,
    purchaseLedger: header.purchaseLedgerId ? { id: header.purchaseLedgerId, name: ledgerNames.get(header.purchaseLedgerId) ?? '' } : null,
    godown: header.godownId ? { id: header.godownId, name: godowns.get(header.godownId) ?? '' } : null,
    supplierReference: header.supplierReference,
    notes: header.notes,
    terms: header.terms,
    expectedDate: header.expectedDate,
    lines: lineViews,
    totals: {
      grossTotal: header.grossTotal,
      discountTotal: header.discountTotal,
      taxableTotal: header.taxableTotal,
      cgstTotal: header.cgstTotal,
      sgstTotal: header.sgstTotal,
      igstTotal: header.igstTotal,
      cessTotal: header.cessTotal,
      rcmCgst: rcm.cgst.toFixed(2),
      rcmSgst: rcm.sgst.toFixed(2),
      rcmIgst: rcm.igst.toFixed(2),
      rcmCess: rcm.cess.toFixed(2),
      rcmTaxTotal: header.rcmTaxTotal,
      itcCgst: itc.cgst.toFixed(2),
      itcSgst: itc.sgst.toFixed(2),
      itcIgst: itc.igst.toFixed(2),
      itcCess: itc.cess.toFixed(2),
      itcTotal: header.itcTotal,
      costTaxTotal: header.costTaxTotal,
      roundOff: header.roundOff,
      grandTotal: header.grandTotal,
    },
    breakup: groupBreakup(lines),
    issues,
    links,
    attachments: attachmentRows.map((a) => ({
      id: a.id,
      fileName: a.fileName,
      contentType: a.contentType,
      sizeBytes: a.sizeBytes,
      uploadedBy: { id: a.uploadedBy, name: uploaderNames.get(a.uploadedBy) ?? '' },
      createdAt: a.createdAt,
    })),
    voucher: voucherRef && voucherRef.number ? { id: voucherRef.id, number: voucherRef.number } : null,
    voucherPreview,
    voidReason: header.voidReason,
    closedAt: header.closedAt,
    closeReason: header.closeReason,
    originalBill: original ? { id: original.id, number: original.number, supplierBillNumber: original.supplierBillNumber, date: original.date } : null,
    kind: header.debitNoteKind,
    reason: header.reason,
  };
}

function groupBreakup(lines: repo.LineRow[]): PurchaseDocumentDetail['breakup'] {
  const groups = new Map<string, { taxRate: Decimal; cessRate: Decimal; reverseCharge: boolean; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal; cess: Decimal }>();
  for (const l of lines) {
    const key = `${new Decimal(l.taxRate).toFixed(4)}|${new Decimal(l.cessRate).toFixed(4)}|${l.reverseCharge ? 1 : 0}`;
    const g = groups.get(key) ?? { taxRate: new Decimal(l.taxRate), cessRate: new Decimal(l.cessRate), reverseCharge: l.reverseCharge, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO };
    g.taxable = g.taxable.plus(l.taxableAmount);
    g.cgst = g.cgst.plus(l.cgstAmount);
    g.sgst = g.sgst.plus(l.sgstAmount);
    g.igst = g.igst.plus(l.igstAmount);
    g.cess = g.cess.plus(l.cessAmount);
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => Number(a.reverseCharge) - Number(b.reverseCharge) || a.taxRate.comparedTo(b.taxRate) || a.cessRate.comparedTo(b.cessRate))
    .map((g) => ({
      taxRate: pct(g.taxRate),
      cessRate: pct(g.cessRate),
      reverseCharge: g.reverseCharge,
      taxable: g.taxable.toFixed(2),
      cgst: g.cgst.toFixed(2),
      sgst: g.sgst.toFixed(2),
      igst: g.igst.toFixed(2),
      cess: g.cess.toFixed(2),
    }));
}

export { lockSourceDocuments };

// ---------------------------------------------------------------- defaults

/** `GET /purchase/defaults` (T-1402 #1): what the new-document form needs. Provisions the `purchase` ledger default on first use. */
export async function getDefaults(ctx: PurchaseCtx): Promise<PurchaseDefaultsView> {
  const env = await loadEnvironment(ctx);
  const purchaseLedger = (await accountingService.resolveLedgerDefaults(ctx, ['purchase'])).purchase;
  const godown = env.inventoryEnabled ? await inventoryService.getDefaultGodown(ctx) : null;
  return {
    recipient: {
      gstin: env.company.gstin,
      stateCode: env.company.stateCode,
      stateHalfLabel: env.company.stateCode && stateKindOf(env.company.stateCode) === 'ut' ? 'UTGST' : 'SGST',
    },
    pricesIncludeTax: env.defaults.taxInclusivePricing,
    roundOff: { enabled: env.defaults.roundOff.enabled },
    defaultPaymentTermsDays: env.defaults.defaultPaymentTermsDays,
    purchaseLedger: { id: purchaseLedger.id, name: purchaseLedger.name },
    inventoryEnabled: env.inventoryEnabled,
    multiGodown: env.multiGodown,
    defaultGodown: godown ? { id: godown.id, name: godown.name } : null,
    features: { purchaseOrders: await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'purchase_orders') },
  };
}
