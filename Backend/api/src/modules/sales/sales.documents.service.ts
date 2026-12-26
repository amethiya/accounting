import {
  ENTRY_RULE_TYPES,
  PLACE_OF_SUPPLY_CODES,
  PRICE_HISTORY_ROWS,
  SALES_MAX_LINES,
  narrationFor,
  type CustomerStanding,
  type LotPickView,
  type Paginated,
  type PriceHistoryQuery,
  type PriceHistoryResponse,
  type SalesDefaultsView,
  type SalesDocumentDetail,
  type SalesDocumentLineView,
  type SalesDocumentListQuery,
  type SalesDocumentSummary,
  type SalesHeaderInput,
  type SalesIssue,
  type SalesIssues,
  type TaxLineInput,
  type VoucherPreview,
  stateKindOf,
  itemUnitViews,
  lineRateInUnit,
  stockQuantityOf,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as agentsRepo from './sales.agents.repository.js';
import { computeForSave, addDaysIso } from './sales.compute.js';
import * as repo from './sales.documents.repository.js';
import { conversionIssues, consumptionByType, linksFor, lockSourceDocuments, resolveSources } from './sales.links.js';
import * as ordersRepo from './sales.orders.repository.js';
import { buildSalesVoucher, SalesVoucherBuildError, type SalesVoucherLedgers } from './sales.posting.js';
import { invoiceTcs } from './sales.tcs.js';
import type { SalesCtx, SalesExtraHeader, SalesTypeSpec } from './sales.types.js';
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
 * T-1302 D1: the generic sales document core. For any `doc_type` it implements save (create and
 * update, which resolve, snapshot and compute), discard, list, detail, validate, number allocation
 * and the row lock. Posting, voiding and copying are the invoice service's (T-1302), issuing the
 * order/challan service's (T-1304). Nothing here writes a voucher or a stock movement.
 *
 * Every function runs in the CALLER's transaction through `ctx.client` and never begins, commits
 * or rolls back. The service takes no permission decisions: the controller does.
 */

export type SalesBody = SalesHeaderInput & SalesExtraHeader;

const ZERO = new Decimal(0);
const fixed4 = (v: string): string => new Decimal(v).toFixed(4);

// ----------------------------------------------------------------- environment

interface Environment {
  defaults: Awaited<ReturnType<typeof settingsService.getDocumentDefaults>>;
  company: { gstin: string | null; stateCode: string | null };
  inventoryEnabled: boolean;
  multiGodown: boolean;
  today: string;
}

export async function loadEnvironment(ctx: SalesCtx): Promise<Environment> {
  const defaults = await settingsService.getDocumentDefaults(ctx.client, ctx.companyId);
  const company = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  const inventoryEnabled = await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'inventory');
  const multiGodown = await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'multi_godown');
  return { defaults, company, inventoryEnabled, multiGodown, today: await repo.today(ctx.client) };
}

async function assertFeature(ctx: SalesCtx, spec: SalesTypeSpec): Promise<void> {
  if (spec.feature && !(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, spec.feature))) {
    throw new AppError('SALES_FEATURE_DISABLED', { feature: spec.feature });
  }
}

async function loadCustomer(ctx: SalesCtx, customerId: string): Promise<Awaited<ReturnType<typeof mastersService.getParty>>> {
  let party;
  try {
    party = await mastersService.getParty(ctx.client, ctx.companyId, customerId);
  } catch (err) {
    if (err instanceof AppError && err.reason === 'MASTERS_PARTY_NOT_FOUND') throw new AppError('SALES_CUSTOMER_INVALID');
    throw err;
  }
  if (party.status !== 'active' || (party.partyType !== 'customer' && party.partyType !== 'both')) throw new AppError('SALES_CUSTOMER_INVALID');
  return party;
}

const addressOf = (p: { addressLine1: string | null; addressLine2: string | null; city: string | null; pincode: string | null }): string | null => {
  const text = [p.addressLine1, p.addressLine2, p.city, p.pincode].filter((x): x is string => !!x).join(', ');
  return text ? text.slice(0, 500) : null;
};

// -------------------------------------------------------------------- prepare

export interface Prepared {
  header: repo.HeaderWrite;
  lines: repo.LineWrite[];
}

/**
 * D2: resolve (customer, items, tax rates, godowns, ledger), snapshot, fill defaults (D3) and
 * compute. The body carries inputs only; every amount stored here is the server's.
 */
export async function prepare(ctx: SalesCtx, spec: SalesTypeSpec, body: SalesBody, env: Environment): Promise<Prepared> {
  await assertFeature(ctx, spec);
  if (!env.company.stateCode) throw new AppError('SALES_COMPANY_STATE_REQUIRED');
  if (body.lines.length < 1 || body.lines.length > SALES_MAX_LINES) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { lines: [{ code: body.lines.length < 1 ? 'TOO_FEW' : 'TOO_MANY' }] } });
  }

  const customer = await loadCustomer(ctx, body.customerId);
  const placeOfSupply = body.placeOfSupply ?? customer.stateCode;
  if (!PLACE_OF_SUPPLY_CODES.includes(placeOfSupply)) throw new AppError('SALES_PLACE_OF_SUPPLY_INVALID', { code: placeOfSupply });
  const pricesIncludeTax = body.pricesIncludeTax ?? env.defaults.taxInclusivePricing;
  if (spec.headerFields.validUntil && body.validUntil && body.validUntil < body.date) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { validUntil: [{ code: 'DATE_RANGE_INVALID' }] } });
  }

  // dueDate (invoices): the given one, else date + credit days (or the company's default terms).
  let dueDate: string | null = null;
  if (spec.headerFields.dueDate) {
    dueDate = body.dueDate ?? addDaysIso(body.date, customer.creditDays ?? env.defaults.defaultPaymentTermsDays);
    if (dueDate < body.date) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { dueDate: [{ code: 'DATE_RANGE_INVALID' }] } });
  }

  // The sales ledger: the given one (an active income ledger), else the `sales` default.
  let salesLedgerId: string | null = null;
  if (spec.headerFields.salesLedger) {
    if (body.salesLedgerId) {
      const [ledger] = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [body.salesLedgerId]);
      if (!ledger || ledger.status !== 'active' || ledger.groupStatus !== 'active' || ledger.nature !== 'income' || ledger.isPartyControl || ledger.inDutiesTaxes) {
        throw new AppError('SALES_LEDGER_INVALID');
      }
      salesLedgerId = ledger.id;
    } else {
      salesLedgerId = (await accountingService.resolveLedgerDefaults(ctx, ['sales'])).sales.id;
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
    if (!g || g.status !== 'active' || (!env.multiGodown && !g.isDefault)) throw new AppError('SALES_GODOWN_INVALID', { lineNo });
  };
  let headerGodown: string | null = null;
  if (env.inventoryEnabled) {
    headerGodown = body.godownId ?? defaultGodown?.id ?? null;
    if (headerGodown) checkGodown(headerGodown, 0);
  } else if (body.godownId) {
    throw new AppError('SALES_GODOWN_INVALID', { lineNo: 0 });
  }

  // Items and tax rates, batched.
  const items = new Map((await mastersService.getItemsByIds(ctx.client, ctx.companyId, body.lines.map((l) => l.itemId))).map((i) => [i.id, i]));
  const rateIds = body.lines.map((l) => l.taxRateId ?? items.get(l.itemId)?.taxRateId).filter((x): x is string => !!x);
  const rates = new Map((await mastersService.getTaxRatesByIds(ctx.client, ctx.companyId, rateIds)).map((r) => [r.id, r]));

  const sources = await resolveSources(
    ctx,
    spec.docType,
    body.customerId,
    body.lines.map((l, i) => ({ lineNo: i + 1, sourceLineId: l.sourceLineId, itemId: l.itemId })),
  );

  // A challan line keeps its godown even when it converts from an order (stock leaves from it, T-1304 D4); other linked lines carry none (D9).
  const keepsLineGodown = spec.stock?.kind === 'challan_out';
  // Batches belong to goods that move with this document, so an order or a quotation keeps none.
  // T-6602: the unit each line is in. T-6603: free goods move with the line and are never charged.
  const units = body.lines.map((l, i) => {
    const item = items.get(l.itemId);
    if (!item) throw new AppError('SALES_ITEM_INVALID', { lineNo: i + 1 });
    const unit = resolveLineUnit(l.unit, item, l.sourceLineId ? sources.get(l.sourceLineId) : undefined);
    if (!unit) throw new AppError('SALES_UNIT_INVALID', { lineNo: i + 1, unit: l.unit ?? '' });
    return { ...unit, freeQuantity: fixed4(l.freeQuantity ?? '0') };
  });
  const stockQuantities = body.lines.map((l, i) => stockQuantityOf({ quantity: l.quantity, ...units[i]! }));
  const tooSmall = stockQuantities.findIndex((q) => q.isZero());
  if (tooSmall >= 0) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { [`lines.${tooSmall}.quantity`]: [{ code: 'TOO_SMALL' }] } });
  const lots = spec.stock ? await inventoryService.cleanLots(ctx, body.lines.map((l, i) => ({ itemId: l.itemId, quantity: stockQuantities[i]!.toFixed(4), lots: l.lots }))) : [];
  const taxInputs: TaxLineInput[] = [];
  const lineBases = body.lines.map((l, i) => {
    const lineNo = i + 1;
    const item = items.get(l.itemId);
    if (!item || item.status !== 'active') throw new AppError('SALES_ITEM_INVALID', { lineNo });
    const taxRateId = l.taxRateId ?? item.taxRateId;
    if (!taxRateId) throw new AppError('SALES_TAX_RATE_REQUIRED', { lineNo });
    const rate = rates.get(taxRateId);
    if (!rate || rate.status !== 'active') throw new AppError('SALES_TAX_RATE_INVALID', { lineNo });
    const hsnCode = l.hsnCode ?? item.hsnCode;
    if (item.itemType === 'goods' && !hsnCode) throw new AppError('SALES_HSN_REQUIRED', { lineNo });
    if (l.godownId && (!l.sourceLineId || keepsLineGodown)) checkGodown(l.godownId, lineNo);
    const source = l.sourceLineId ? sources.get(l.sourceLineId) : undefined;
    taxInputs.push({
      kind: 'quantity',
      quantity: fixed4(l.quantity),
      rate: fixed4(l.rate),
      discount: l.discount ? { kind: l.discount.kind, value: fixed4(l.discount.value) } : null,
      taxRate: rate.rate,
      cessRate: rate.cessRate,
    });
    return { l, lineNo, item, rate, hsnCode, source };
  });

  const computed = computeForSave(
    { supplierStateCode: env.company.stateCode, placeOfSupply, pricesIncludeTax, roundOff: body.roundOffEnabled ?? env.defaults.roundOff.enabled },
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
      // A line from a challan or any source carries no godown (D9); service lines never have one.
      godownId: b.item.itemType === 'goods' && (!b.l.sourceLineId || keepsLineGodown) ? (b.l.godownId ?? null) : null,
      quantity: fixed4(b.l.quantity),
      freeQuantity: units[i]!.freeQuantity,
      rate: fixed4(b.l.rate),
      discountKind: b.l.discount?.kind ?? null,
      discountValue: b.l.discount ? fixed4(b.l.discount.value) : null,
      grossAmount: r.grossAmount,
      discountAmount: r.discountAmount,
      taxableAmount: r.taxableAmount,
      taxRateId: b.rate.id,
      taxRate: new Decimal(b.rate.rate).toFixed(4),
      cessRate: new Decimal(b.rate.cessRate).toFixed(4),
      cgstRate: new Decimal(r.cgstRate).toFixed(4),
      sgstRate: new Decimal(r.sgstRate).toFixed(4),
      igstRate: new Decimal(r.igstRate).toFixed(4),
      cgstAmount: r.cgstAmount,
      sgstAmount: r.sgstAmount,
      igstAmount: r.igstAmount,
      cessAmount: r.cessAmount,
      lineTotal: r.lineTotal,
      sourceDocumentId: b.source?.documentId ?? null,
      sourceLineId: b.l.sourceLineId ?? null,
      lots: lots[i] ?? [],
    };
  });

  const rules = await settingsService.getEntryRules(ctx.client, ctx.companyId, spec.docType);
  const agent = body.agentId ? await agentsRepo.findAgent(ctx.client, ctx.companyId, body.agentId) : null;
  if (body.agentId && !agent) throw new AppError('SALES_AGENT_NOT_FOUND');

  const t = computed.totals;
  // T-6707: collected on what the customer owes with GST, and added to it.
  const tcs = spec.docType === 'sales_invoice' && body.tcsSectionCode ? await invoiceTcs().work(ctx, { customerId: customer.id, date: body.date, sectionCode: body.tcsSectionCode, base: t.grandTotal }) : null;
  const header: repo.HeaderWrite = {
    date: body.date,
    dueDate,
    validUntil: spec.headerFields.validUntil ? (body.validUntil ?? null) : null,
    customerId: customer.id,
    customerName: customer.name,
    customerGstin: customer.gstin,
    customerStateCode: customer.stateCode,
    billingAddress: addressOf(customer),
    shipToName: body.shipTo?.name || null,
    shipToAddress: body.shipTo?.address || null,
    shipToStateCode: body.shipTo?.stateCode || null,
    placeOfSupply,
    supplierStateCode: env.company.stateCode,
    supplierGstin: env.company.gstin,
    taxRegime: computed.regime,
    pricesIncludeTax,
    salesLedgerId,
    godownId: headerGodown,
    customerReference: body.customerReference || null,
    customerReferenceDate: body.customerReferenceDate || null,
    notes: narrationFor(rules, body.notes, { party: customer.name, reference: body.customerReference, date: body.date }),
    terms: body.terms || null,
    agentId: agent?.id ?? null,
    agentCommissionPercent: agent ? (body.agentCommissionPercent ?? agent.commissionPercent) : null,
    grossTotal: t.grossTotal,
    discountTotal: t.discountTotal,
    taxableTotal: t.taxableTotal,
    cgstTotal: t.cgstTotal,
    sgstTotal: t.sgstTotal,
    igstTotal: t.igstTotal,
    cessTotal: t.cessTotal,
    roundOff: t.roundOff,
    grandTotal: new Decimal(t.grandTotal).plus(tcs?.amount ?? 0).toFixed(2),
    tcsSectionCode: tcs?.sectionCode ?? null,
    tcsRate: tcs?.rate ?? null,
    tcsBase: tcs?.base ?? null,
    tcsAmount: tcs?.amount ?? '0.00',
  };
  return { header, lines };
}

// ---------------------------------------------------------------------- audit

type AuditStep = 'agent_set' | 'created' | 'updated' | 'issued' | 'posted' | 'discarded' | 'voided' | 'closed' | 'reopened' | 'outcome_set';
const AUDIT: Record<AuditStep, string> = {
  created: AUDIT_ACTIONS.SALES_DOCUMENT_CREATED,
  updated: AUDIT_ACTIONS.SALES_DOCUMENT_UPDATED,
  issued: AUDIT_ACTIONS.SALES_DOCUMENT_ISSUED,
  posted: AUDIT_ACTIONS.SALES_DOCUMENT_POSTED,
  discarded: AUDIT_ACTIONS.SALES_DOCUMENT_DISCARDED,
  voided: AUDIT_ACTIONS.SALES_DOCUMENT_VOIDED,
  closed: AUDIT_ACTIONS.SALES_DOCUMENT_CLOSED,
  reopened: AUDIT_ACTIONS.SALES_DOCUMENT_REOPENED,
  agent_set: AUDIT_ACTIONS.SALES_DOCUMENT_AGENT_SET,
  outcome_set: AUDIT_ACTIONS.SALES_DOCUMENT_OUTCOME_SET,
};

/** Summaries carry type, number, date, customer id, totals and line count: never line detail, notes or addresses. */
export async function audit(ctx: SalesCtx, step: AuditStep, header: Pick<repo.HeaderRow, 'id' | 'docType' | 'number' | 'date' | 'customerId' | 'grandTotal'>, lineCount: number, extra: Record<string, unknown> = {}): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action: AUDIT[step],
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'sales_document',
      entityId: header.id,
      summary: { docType: header.docType, number: header.number, date: header.date, customerId: header.customerId, grandTotal: header.grandTotal, lineCount, ...extra },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
}

// ------------------------------------------------------------- lock and checks

/** `FOR UPDATE` on the header; a missing document, or one of another type, is not found. */
export async function lockDocument(ctx: SalesCtx, spec: SalesTypeSpec, id: string): Promise<repo.HeaderRow> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id, true);
  if (!header || header.docType !== spec.docType) throw new AppError('SALES_DOCUMENT_NOT_FOUND');
  return header;
}

export function assertState(header: repo.HeaderRow, allowed: repo.HeaderRow['status'], action: string, expectedVersion?: number): void {
  if (header.status !== allowed) throw new AppError('SALES_DOCUMENT_STATE_INVALID', { status: header.status, action });
  if (expectedVersion !== undefined && header.version !== expectedVersion) {
    throw new AppError('SALES_VERSION_CONFLICT', { expected: expectedVersion, current: header.version });
  }
}

// ---------------------------------------------------------------------- writes

/**
 * Creates a draft. `idempotency` makes the call replay-safe: the same key and body returns the
 * earlier document (`replayed: true`), the same key with other content is
 * `SALES_IDEMPOTENCY_MISMATCH`.
 */
export async function createDraft(
  ctx: SalesCtx,
  spec: SalesTypeSpec,
  body: SalesBody,
  opts: { idempotency?: { key: string; hash: string } | undefined; copiedFromId?: string | undefined; recurring?: { profileId: string; occurrence: string } | undefined } = {},
): Promise<{ id: string; replayed: boolean }> {
  if (opts.idempotency) {
    await repo.lockIdempotencyKey(ctx.client, ctx.companyId, opts.idempotency.key);
    const earlier = await repo.findByIdempotencyKey(ctx.client, ctx.companyId, opts.idempotency.key);
    if (earlier) {
      if (earlier.idempotencyHash !== opts.idempotency.hash || earlier.docType !== spec.docType) throw new AppError('SALES_IDEMPOTENCY_MISMATCH');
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
    ...(opts.copiedFromId ? { copiedFromId: opts.copiedFromId } : {}),
    ...(opts.recurring ? { recurringProfileId: opts.recurring.profileId, recurringOccurrence: opts.recurring.occurrence } : {}),
  });
  await repo.insertLines(ctx.client, ctx.companyId, id, lines);
  await audit(ctx, 'created', { id, docType: spec.docType, number: null, date: body.date, customerId: body.customerId, grandTotal: header.grandTotal ?? '0.00' }, lines.length);
  return { id, replayed: false };
}

/** Replaces every line (D1). Only a draft, and only at the version the caller saw. */
export async function updateDraft(ctx: SalesCtx, spec: SalesTypeSpec, id: string, body: SalesBody, expectedVersion: number): Promise<void> {
  const current = await lockDocument(ctx, spec, id);
  assertState(current, 'draft', 'edited', expectedVersion);
  const env = await loadEnvironment(ctx);
  const { header, lines } = await prepare(ctx, spec, body, env);
  await repo.deleteLines(ctx.client, ctx.companyId, id);
  await repo.insertLines(ctx.client, ctx.companyId, id, lines);
  await repo.updateHeader(ctx.client, ctx.companyId, id, header, ctx.actor.userId);
  await audit(ctx, 'updated', { id, docType: spec.docType, number: current.number, date: body.date, customerId: body.customerId, grandTotal: header.grandTotal ?? '0.00' }, lines.length, {
    previousDate: current.date,
  });
}

/** Discards an unnumbered draft. A numbered document is voided, never discarded. */
export async function discardDraft(ctx: SalesCtx, spec: SalesTypeSpec, id: string, expectedVersion: number): Promise<void> {
  const current = await lockDocument(ctx, spec, id);
  assertState(current, 'draft', 'discarded', expectedVersion);
  if (current.number !== null) throw new AppError('SALES_DOCUMENT_STATE_INVALID', { status: 'numbered', action: 'discarded' });
  await repo.markDiscarded(ctx.client, ctx.companyId, id, ctx.actor.userId);
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  await audit(ctx, 'discarded', current, lines.length);
}

/** Allocates the number from the type's series in the financial year of the date, unless the document already has one. */
export async function allocateNumber(
  ctx: SalesCtx,
  spec: SalesTypeSpec,
  header: repo.HeaderRow,
  fy: { id: string; token: string },
): Promise<{ number: string; seriesKey: string; seq: number }> {
  if (header.number !== null && header.seriesKey !== null && header.seriesSeq !== null) {
    return { number: header.number, seriesKey: header.seriesKey, seq: Number(header.seriesSeq) };
  }
  return numberingService.allocate(ctx.client, { companyId: ctx.companyId, financialYearId: fy.id, fyToken: fy.token, seriesKey: spec.seriesKey });
}

// -------------------------------------------------------------------- validate

/** The movement lines a posting would write (D7): goods lines not taken from a challan, from the line's godown or the header's. */
export async function stockLinesOf(
  ctx: SalesCtx,
  spec: SalesTypeSpec,
  header: repo.HeaderRow,
  lines: repo.LineRow[],
): Promise<Array<{ itemId: string; godownId: string; direction: 'in' | 'out'; kind: 'sale_out' | 'challan_out' | 'sales_return_in' | 'packing_out'; quantity: string; sourceLineId?: string; lots?: LotPickView[] }>> {
  if (!spec.stock) return [];
  const fallback = header.godownId ?? (await inventoryService.getDefaultGodown(ctx))?.id ?? null;
  const out = [];
  for (const l of lines) {
    if (l.itemType !== 'goods' || l.stockQuantity === null) continue;
    if (l.sourceDocType === 'delivery_challan') continue; // Q-INV-06 A: the challan already moved it
    const godownId = l.godownId ?? fallback;
    if (!godownId) throw new AppError('SALES_GODOWN_INVALID', { lineNo: l.lineNo });
    out.push({ itemId: l.itemId, godownId, direction: spec.stock.direction, kind: spec.stock.kind, quantity: l.stockQuantity, sourceLineId: l.id, lots: l.lots });
  }
  // The boxes, bags and tape the goods go out in (T-6605). A return does not bring them back.
  return spec.stock.direction === 'out' ? [...out, ...(await inventoryService.packingLinesFor(ctx, out))] : out;
}

const toIssue = (err: AppError): SalesIssue => {
  const lineNo = typeof err.params?.lineNo === 'number' ? err.params.lineNo : undefined;
  return { code: err.reason, ...(err.params ? { params: err.params } : {}), ...(lineNo !== undefined ? { lineNo } : {}) };
};

/**
 * D4: the one validation (read-only), reused by the detail, by post, issue and submit. `mode:
 * 'post'` makes an over-conversion blocking; on a draft it is a warning. Warnings never block
 * (Q-INV-05 A, Q-ACC-08 A).
 */
export async function validate(
  ctx: SalesCtx,
  spec: SalesTypeSpec,
  header: repo.HeaderRow,
  lines: repo.LineRow[],
  mode: 'draft' | 'post',
  env?: Environment,
): Promise<SalesIssues> {
  const e = env ?? (await loadEnvironment(ctx));
  const blocking: SalesIssue[] = [];
  const warnings: SalesIssue[] = [];
  const guard = async (fn: () => Promise<void> | void): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      if (err instanceof AppError) blocking.push(toIssue(err));
      else throw err;
    }
  };

  if (lines.length < 1 || lines.length > SALES_MAX_LINES) blocking.push({ code: 'REQUEST_VALIDATION_FAILED' });
  if (spec.requiresGstin) {
    if (!e.company.gstin) blocking.push({ code: 'SALES_COMPANY_GSTIN_REQUIRED' });
    if (!e.company.stateCode) blocking.push({ code: 'SALES_COMPANY_STATE_REQUIRED' });
  }
  await guard(async () => {
    await accountingService.assertDocumentDate(ctx, header.date, { dryRun: true });
  });

  // Customer: active and a customer; its control ledger usable for a posting type.
  let party: Awaited<ReturnType<typeof mastersService.getParty>> | null = null;
  await guard(async () => {
    party = await loadCustomer(ctx, header.customerId);
  });
  if (!PLACE_OF_SUPPLY_CODES.includes(header.placeOfSupply)) blocking.push({ code: 'SALES_PLACE_OF_SUPPLY_INVALID', params: { code: header.placeOfSupply } });

  // Items, tax rates and HSN.
  const items = new Map((await mastersService.getItemsByIds(ctx.client, ctx.companyId, lines.map((l) => l.itemId))).map((i) => [i.id, i]));
  const rates = new Map((await mastersService.getTaxRatesByIds(ctx.client, ctx.companyId, lines.map((l) => l.taxRateId))).map((r) => [r.id, r]));
  // T-1305: a credit note copies item and tax rate from the posted invoice, so a later deactivation does not block a return.
  const copiesInvoice = spec.docType === 'credit_note';
  for (const l of lines) {
    const item = items.get(l.itemId);
    if (!copiesInvoice && (!item || item.status !== 'active')) blocking.push({ code: 'SALES_ITEM_INVALID', params: { lineNo: l.lineNo }, lineNo: l.lineNo });
    const rate = rates.get(l.taxRateId);
    if (!copiesInvoice && (!rate || rate.status !== 'active')) blocking.push({ code: 'SALES_TAX_RATE_INVALID', params: { lineNo: l.lineNo }, lineNo: l.lineNo });
    if (l.itemType === 'goods' && !l.hsnCode) blocking.push({ code: 'SALES_HSN_REQUIRED', params: { lineNo: l.lineNo }, lineNo: l.lineNo });
  }

  const grand = new Decimal(header.grandTotal);
  if (spec.requiresPositiveTotal && !grand.gt(ZERO)) blocking.push({ code: 'SALES_TOTAL_ZERO' });
  if (spec.direction && (e.defaults.roundOff.enabled || !new Decimal(header.roundOff).isZero()) && !e.defaults.roundOff.ledger) {
    blocking.push({ code: 'SALES_ROUND_OFF_LEDGER_MISSING' });
  }

  if (header.salesLedgerId) {
    const [ledger] = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [header.salesLedgerId]);
    if (!ledger || ledger.status !== 'active' || ledger.groupStatus !== 'active') blocking.push({ code: 'SALES_LEDGER_INVALID' });
  }

  // Conversion remaining quantities: blocking when posting or issuing, a warning on a draft.
  // A credit note's lines point at invoice lines; its own remaining check (T-1305 D2) replaces this one.
  if (spec.docType !== 'credit_note') {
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
  checkRequired(rules, issues, { narration: header.notes, ...(spec.docType === 'credit_note' ? {} : { reference: header.customerReference }) });
  if (rules.priceChange !== 'allow' && !copiesInvoice) {
    for (const l of lines) {
      const usual = items.get(l.itemId)?.saleRate;
      // A line taken from an order or a quotation keeps the rate agreed there.
      if (l.sourceLineId || !l.rate || !usual || new Decimal(usual).isZero() || new Decimal(lineRateInUnit(usual, '1', l.unitFactor)).eq(l.rate)) continue;
      report(rules.priceChange, issues, { code: 'ENTRY_PRICE_CHANGED', params: { lineNo: l.lineNo }, lineNo: l.lineNo });
    }
  }

  // ---- warnings
  if (header.date > e.today) warnings.push({ code: 'DATE_IN_FUTURE', params: { date: header.date, today: e.today } });
  const p = party as Awaited<ReturnType<typeof mastersService.getParty>> | null;
  if (p) {
    if (p.gstin && p.gstin.slice(0, 2) !== header.customerStateCode) {
      warnings.push({ code: 'SALES_GSTIN_STATE_MISMATCH', params: { gstinState: p.gstin.slice(0, 2), stateCode: header.customerStateCode } });
    }
    // D10: warn unless the company's rule says stop. Only before posting (a posted invoice is already in the balance).
    if (spec.creditLimit && rules.creditLimit !== 'allow' && p.creditLimit !== null && p.ledgerId && header.status === 'draft') {
      const outstanding = new Decimal(await accountingService.getLedgerClosingBalance(ctx, p.ledgerId, e.today));
      if (outstanding.plus(grand).gt(p.creditLimit)) {
        const params = { limit: new Decimal(p.creditLimit).toFixed(2), outstanding: outstanding.toFixed(2), total: grand.toFixed(2) };
        report(rules.creditLimit, issues, { code: 'SALES_CREDIT_LIMIT_EXCEEDED', params }, { code: 'ENTRY_CREDIT_LIMIT', params });
      }
    }
    if (rules.overdue !== 'allow' && ENTRY_RULES_WITH_OVERDUE.has(spec.docType) && header.status === 'draft') {
      const late = await overdueOf(ctx, header.customerId);
      if (late.count > 0) report(rules.overdue, issues, { code: 'ENTRY_CUSTOMER_OVERDUE', params: { count: late.count, amount: late.amount, since: late.since } });
    }
  }

  // Stock: what posting would write, previewed for a negative-stock warning (or a stop, by the company's rule).
  if (spec.stock && e.inventoryEnabled && blocking.length === 0) {
    await guard(async () => {
      const movement = await stockLinesOf(ctx, spec, header, lines);
      if (movement.length === 0) return;
      const preview = await inventoryService.previewMovements(
        ctx,
        { module: 'sales', type: spec.reviewType, id: header.id },
        { date: header.date, lines: movement },
      );
      if (preview.lotError && mode === 'post') throw preview.lotError;
      for (const w of preview.warnings) {
        if (w.code !== 'STOCK_GOES_NEGATIVE') warnings.push({ code: w.code, params: w.params });
        else if (spec.stock?.direction === 'in') warnings.push({ code: w.code, params: w.params });
        else {
          const item = lines.find((l) => l.itemId === w.params['itemId'])?.itemName ?? '';
          report(rules.negativeStock, issues, { code: w.code, params: w.params }, { code: 'ENTRY_STOCK_SHORT', params: { item, quantity: String(w.params['quantity'] ?? '') } });
        }
      }
    });
  }
  return { blocking, warnings };
}

const ENTRY_RULES_WITH_OVERDUE: ReadonlySet<string> = new Set(Object.entries(ENTRY_RULE_TYPES).flatMap(([type, keys]) => ((keys as readonly string[]).includes('overdue') ? [type] : [])));

/** This customer's posted invoices past their due date with money still to come. */
export async function overdueOf(ctx: SalesCtx, customerId: string): Promise<{ count: number; amount: string; since: string }> {
  const late = await repo.listPastDue(ctx.client, ctx.companyId, customerId);
  const owed = new Map((await bankingSettlement.getSettlements(ctx, 'sales_invoice', late.map((d) => d.id))).map((s) => [s.targetId, new Decimal(s.balance)]));
  const open = late.filter((d) => owed.get(d.id)?.gt(ZERO));
  return { count: open.length, amount: open.reduce((sum, d) => sum.plus(owed.get(d.id)!), ZERO).toFixed(2), since: open[0]?.dueDate ?? '' };
}

/** What the customer owes today, for the person typing their next bill (T-6503). */
export async function customerStanding(ctx: SalesCtx, customerId: string): Promise<CustomerStanding> {
  const party = await loadCustomer(ctx, customerId);
  const today = await repo.today(ctx.client);
  const late = await overdueOf(ctx, customerId);
  return {
    outstanding: party.ledgerId ? new Decimal(await accountingService.getLedgerClosingBalance(ctx, party.ledgerId, today)).toFixed(2) : '0.00',
    creditLimit: party.creditLimit,
    creditDays: party.creditDays,
    overdueCount: late.count,
    overdueAmount: late.amount,
    oldestDueDate: late.since || null,
  };
}

export async function priceHistory(ctx: SalesCtx, query: PriceHistoryQuery): Promise<PriceHistoryResponse> {
  const rows = await repo.listPrices(ctx.client, ctx.companyId, query.itemId, null, PRICE_HISTORY_ROWS);
  const last = query.partyId ? (await repo.listPrices(ctx.client, ctx.companyId, query.itemId, query.partyId, 1))[0] ?? null : null;
  return { last, rows };
}

/** Rethrows the first blocking issue as its typed error (post, issue and submit refuse with the reason). */
export function throwFirstBlocking(issues: SalesIssues): void {
  const first = issues.blocking[0];
  if (!first) return;
  throw new AppError(first.code as never, (first.params ?? {}) as never);
}

// ------------------------------------------------------------- voucher preview

export interface LedgerSet {
  ledgers: SalesVoucherLedgers;
  names: Map<string, { name: string; groupName: string }>;
}

/** The ledgers a posting of this document uses (D6). Resolves the logical defaults, provisioning a missing one in the caller's transaction. */
export async function ledgersFor(ctx: SalesCtx, header: repo.HeaderRow, env: Environment): Promise<SalesVoucherLedgers> {
  const [target] = await mastersService.getPartyPostingTargets(ctx.client, ctx.companyId, [header.customerId]);
  if (!target || target.status !== 'active' || !target.ledgerId || !target.ledgerActive) throw new AppError('SALES_CUSTOMER_INVALID');
  const wanted = (['output_cgst', 'output_sgst', 'output_igst', 'output_cess'] as const).filter((k) => {
    const total = { output_cgst: header.cgstTotal, output_sgst: header.sgstTotal, output_igst: header.igstTotal, output_cess: header.cessTotal }[k];
    return !new Decimal(total).isZero();
  });
  const tcs = new Decimal(header.tcsAmount).isZero() ? [] : (['tcs_payable'] as const);
  const resolved = await accountingService.resolveLedgerDefaults(ctx, ['sales', ...wanted, ...tcs] as const);
  const any = resolved as Record<string, { id: string } | undefined>;
  if (!header.salesLedgerId) throw new AppError('SALES_LEDGER_INVALID');
  return {
    customer: target.ledgerId,
    sales: header.salesLedgerId,
    outputCgst: any.output_cgst?.id ?? '',
    outputSgst: any.output_sgst?.id ?? '',
    outputIgst: any.output_igst?.id ?? '',
    outputCess: any.output_cess?.id ?? '',
    tcsPayable: any.tcs_payable?.id ?? '',
    roundOff: env.defaults.roundOff.ledger?.id ?? null,
  };
}

export function voucherFor(header: repo.HeaderRow, ledgers: SalesVoucherLedgers, direction: 'sale' | 'return') {
  try {
    return buildSalesVoucher(header, ledgers, direction);
  } catch (err) {
    if (err instanceof SalesVoucherBuildError) throw new AppError('SALES_ROUND_OFF_LEDGER_MISSING');
    throw err;
  }
}

export async function previewOf(ctx: SalesCtx, spec: SalesTypeSpec, header: repo.HeaderRow, env: Environment): Promise<VoucherPreview | null> {
  if (!spec.direction) return null;
  try {
    const ledgers = await ledgersFor(ctx, header, env);
    const voucher = voucherFor(header, ledgers, spec.direction);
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

const iso = (v: string | null): string | null => v;

async function summaries(ctx: SalesCtx, spec: SalesTypeSpec, headers: repo.HeaderRow[]): Promise<SalesDocumentSummary[]> {
  const derived = await ordersRepo.derivedStatuses(ctx.client, ctx.companyId, spec.docType, headers.map((h) => h.id), await repo.today(ctx.client));
  const names = await repo.listUserNames(ctx.client, headers.map((h) => h.createdBy));
  const heads = await reviewService.getReviewHeads(ctx.client, ctx.companyId, spec.reviewType, headers.map((h) => h.id));
  return headers.map((h) => ({
    id: h.id,
    docType: h.docType,
    number: h.number,
    date: h.date,
    status: h.status,
    customer: { id: h.customerId, name: h.customerName },
    placeOfSupply: h.placeOfSupply,
    grandTotal: h.grandTotal,
    dueDate: h.dueDate,
    createdBy: { id: h.createdBy, name: names.get(h.createdBy) ?? '' },
    createdAt: h.createdAt,
    issuedAt: h.issuedAt,
    review: heads.get(h.id) ?? null,
    derivedStatus: derived.get(h.id) ?? null,
  }));
}

export async function list(ctx: SalesCtx, spec: SalesTypeSpec, query: SalesDocumentListQuery & { derivedStatus?: string | undefined; dueFrom?: string | undefined; dueTo?: string | undefined; overdue?: boolean | undefined; recurringProfileId?: string | undefined; kind?: 'return' | 'adjustment' | undefined; invoiceId?: string | undefined }): Promise<Paginated<SalesDocumentSummary>> {
  let onlyIds = query.reviewState ? await reviewService.getDocumentIdsByState(ctx.client, ctx.companyId, spec.reviewType, query.reviewState) : undefined;
  if (query.derivedStatus) {
    // The derived status is computed, not stored: resolve the matching ids first, then page over them.
    const derived = await ordersRepo.derivedStatuses(ctx.client, ctx.companyId, spec.docType, null, await repo.today(ctx.client));
    const matching = [...derived].filter(([, status]) => status === query.derivedStatus).map(([id]) => id);
    onlyIds = onlyIds ? onlyIds.filter((id) => matching.includes(id)) : matching;
  }
  if (query.overdue && spec.docType === 'sales_invoice') {
    // Whether it is paid is known to banking, so the due date alone is not enough.
    const overdue = new Set(await bankingSettlement.listOverdueIds(ctx, 'sales_invoice'));
    onlyIds = onlyIds ? onlyIds.filter((id) => overdue.has(id)) : [...overdue];
  }
  const { rows, total } = await repo.listHeaders(ctx.client, ctx.companyId, {
    docType: spec.docType,
    status: query.status,
    customerId: query.customerId,
    from: query.from,
    to: query.to,
    dueFrom: query.dueFrom,
    dueTo: query.dueTo,
    overdue: query.overdue,
    recurringProfileId: query.recurringProfileId,
    kind: query.kind,
    invoiceId: query.invoiceId,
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
 * The full detail (D12): no cost, purchase rate or margin is ever read into it. `voucherPreview` is
 * only for a caller holding `<module>.approve` and only while the document is a draft.
 */
export async function getDetail(ctx: SalesCtx, spec: SalesTypeSpec, id: string, opts: { issues?: SalesIssues } = {}): Promise<SalesDocumentDetail> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id);
  if (!header || header.docType !== spec.docType) throw new AppError('SALES_DOCUMENT_NOT_FOUND');
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  const env = await loadEnvironment(ctx);
  const [summary] = await summaries(ctx, spec, [header]);

  const itemInfo = new Map((await mastersService.getItemsByIds(ctx.client, ctx.companyId, lines.map((l) => l.itemId))).map((i) => [i.id, i]));
  const godowns = new Map(
    (await inventoryService.getGodownsByIds(ctx, [header.godownId, ...lines.map((l) => l.godownId)].filter((x): x is string => !!x))).map((g) => [g.id, g.name]),
  );
  const ledgerNames = header.salesLedgerId ? new Map((await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [header.salesLedgerId])).map((l) => [l.id, l.name])) : new Map<string, string>();
  const voucherRef = header.voucherId ? (await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.voucherId]))[0] : undefined;
  const consumption = await consumptionByType(ctx.client, ctx.companyId, lines.map((l) => l.id));
  const links = await linksFor(ctx.client, ctx.companyId, id);
  const copiedFrom = header.copiedFromId ? (await repo.findHeader(ctx.client, ctx.companyId, header.copiedFromId)) : null;
  const original = header.originalInvoiceId ? await repo.findHeader(ctx.client, ctx.companyId, header.originalInvoiceId) : null;

  const agent = header.agentId ? await agentsRepo.findAgent(ctx.client, ctx.companyId, header.agentId) : null;

  const issues = opts.issues ?? (header.status === 'draft' ? await validate(ctx, spec, header, lines, 'draft', env) : { blocking: [], warnings: [] });
  const canApprove = ctx.permissions.has('sales.approve');
  const voucherPreview = canApprove && header.status === 'draft' ? await previewOf(ctx, spec, header, env) : null;

  const lineViews: SalesDocumentLineView[] = lines.map((l) => {
    const used = consumption.get(l.id);
    const sum = (types: string[]): Decimal => [...(used?.entries() ?? [])].filter(([t]) => types.includes(t)).reduce((s, [, v]) => s.plus(v.quantity), ZERO);
    const isCredited = spec.docType === 'sales_invoice';
    const credited = used?.get('credit_note');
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
      taxRate: { id: l.taxRateId, rate: l.taxRate, cessRate: l.cessRate },
      cgstRate: l.cgstRate,
      cgstAmount: l.cgstAmount,
      sgstRate: l.sgstRate,
      sgstAmount: l.sgstAmount,
      igstRate: l.igstRate,
      igstAmount: l.igstAmount,
      cessAmount: l.cessAmount,
      lineTotal: l.lineTotal,
      lots: l.lots,
      unitFactor: new Decimal(l.unitFactor).toString(),
      stockUnit: itemInfo.get(l.itemId)?.unit ?? l.unit,
      ...(itemInfo.has(l.itemId) ? itemUnitViews(itemInfo.get(l.itemId)!) : {}),
      freeQuantity: l.freeQuantity,
      source: l.sourceDocumentId && l.sourceLineId && l.sourceDocType ? { documentId: l.sourceDocumentId, docType: l.sourceDocType, number: l.sourceNumber, lineId: l.sourceLineId } : null,
      fulfilledQuantity: spec.docType === 'sales_order' || spec.docType === 'delivery_challan' ? sum(['delivery_challan', 'sales_invoice']).toFixed(4) : null,
      ...(isCredited ? { returnedFree: (credited?.free ?? ZERO).toFixed(4) } : {}),
      creditedQuantity: isCredited ? (credited?.quantity ?? ZERO).toFixed(4) : null,
      creditedTaxable: isCredited ? (credited?.taxable ?? ZERO).toFixed(2) : null,
    };
  });

  const breakup = groupBreakup(lines);
  return {
    ...summary!,
    version: header.version,
    customerSnapshot: { name: header.customerName, gstin: header.customerGstin, stateCode: header.customerStateCode, billingAddress: header.billingAddress },
    shipTo: header.shipToName || header.shipToAddress || header.shipToStateCode ? { name: header.shipToName, address: header.shipToAddress, stateCode: header.shipToStateCode } : null,
    supplier: { gstin: header.supplierGstin, stateCode: header.supplierStateCode },
    taxRegime: header.taxRegime,
    stateHalfLabel: header.supplierStateCode && stateKindOf(header.supplierStateCode) === 'ut' ? 'UTGST' : 'SGST',
    pricesIncludeTax: header.pricesIncludeTax,
    salesLedger: header.salesLedgerId ? { id: header.salesLedgerId, name: ledgerNames.get(header.salesLedgerId) ?? '' } : null,
    godown: header.godownId ? { id: header.godownId, name: godowns.get(header.godownId) ?? '' } : null,
    customerReference: header.customerReference,
    customerReferenceDate: header.customerReferenceDate,
    notes: header.notes,
    terms: header.terms,
    validUntil: header.validUntil,
    lines: lineViews,
    totals: {
      grossTotal: header.grossTotal,
      discountTotal: header.discountTotal,
      taxableTotal: header.taxableTotal,
      cgstTotal: header.cgstTotal,
      sgstTotal: header.sgstTotal,
      igstTotal: header.igstTotal,
      cessTotal: header.cessTotal,
      roundOff: header.roundOff,
      grandTotal: header.grandTotal,
    },
    tcs: header.tcsSectionCode ? { sectionCode: header.tcsSectionCode, rate: new Decimal(header.tcsRate ?? 0).toString(), base: header.tcsBase ?? '0.00', amount: header.tcsAmount } : null,
    breakup,
    issues,
    links,
    voucher: voucherRef && voucherRef.number ? { id: voucherRef.id, number: voucherRef.number } : null,
    voucherPreview,
    voidReason: header.voidReason,
    copiedFrom: copiedFrom ? { id: copiedFrom.id, number: copiedFrom.number } : null,
    quotationOutcome: header.quotationOutcome,
    closedAt: iso(header.closedAt),
    closeReason: header.closeReason,
    originalInvoice: original ? { id: original.id, number: original.number, date: original.date } : null,
    creditNoteKind: header.creditNoteKind,
    reason: header.reason,
    recurringProfileId: header.recurringProfileId,
    agent: agent ? { id: agent.id, name: agent.name, commissionPercent: new Decimal(header.agentCommissionPercent ?? 0).toString() } : null,
  };
}

function groupBreakup(lines: repo.LineRow[]): SalesDocumentDetail['breakup'] {
  const groups = new Map<string, { taxRate: Decimal; cessRate: Decimal; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal; cess: Decimal }>();
  for (const l of lines) {
    const key = `${new Decimal(l.taxRate).toFixed(4)}|${new Decimal(l.cessRate).toFixed(4)}`;
    const g = groups.get(key) ?? { taxRate: new Decimal(l.taxRate), cessRate: new Decimal(l.cessRate), taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO };
    g.taxable = g.taxable.plus(l.taxableAmount);
    g.cgst = g.cgst.plus(l.cgstAmount);
    g.sgst = g.sgst.plus(l.sgstAmount);
    g.igst = g.igst.plus(l.igstAmount);
    g.cess = g.cess.plus(l.cessAmount);
    groups.set(key, g);
  }
  const pct = (v: Decimal): string => v.toDecimalPlaces(4).toFixed(4).replace(/0{1,2}$/, '');
  return [...groups.values()]
    .sort((a, b) => a.taxRate.comparedTo(b.taxRate) || a.cessRate.comparedTo(b.cessRate))
    .map((g) => ({ taxRate: pct(g.taxRate), cessRate: pct(g.cessRate), taxable: g.taxable.toFixed(2), cgst: g.cgst.toFixed(2), sgst: g.sgst.toFixed(2), igst: g.igst.toFixed(2), cess: g.cess.toFixed(2) }));
}

export { lockSourceDocuments };

// ---------------------------------------------------------------- defaults

/** `GET /sales/defaults` (T-1302 #1): what the new-document form needs. Provisions the `sales` ledger default on first use. */
export async function getDefaults(ctx: SalesCtx): Promise<SalesDefaultsView> {
  const env = await loadEnvironment(ctx);
  const salesLedger = (await accountingService.resolveLedgerDefaults(ctx, ['sales'])).sales;
  const godown = env.inventoryEnabled ? await inventoryService.getDefaultGodown(ctx) : null;
  const flag = (key: string): Promise<boolean> => settingsService.isFeatureEnabled(ctx.client, ctx.companyId, key);
  return {
    supplier: {
      gstin: env.company.gstin,
      stateCode: env.company.stateCode,
      stateHalfLabel: env.company.stateCode && stateKindOf(env.company.stateCode) === 'ut' ? 'UTGST' : 'SGST',
    },
    pricesIncludeTax: env.defaults.taxInclusivePricing,
    roundOff: { enabled: env.defaults.roundOff.enabled },
    defaultPaymentTermsDays: env.defaults.defaultPaymentTermsDays,
    salesLedger: { id: salesLedger.id, name: salesLedger.name },
    inventoryEnabled: env.inventoryEnabled,
    multiGodown: env.multiGodown,
    defaultGodown: godown ? { id: godown.id, name: godown.name } : null,
    features: {
      quotations: await flag('quotations'),
      proformaInvoices: await flag('proforma_invoices'),
      salesAgents: await flag('sales_agents'),
      salesOrders: await flag('sales_orders'),
      deliveryChallans: await flag('delivery_challans'),
      recurringInvoices: await flag('recurring_invoices'),
    },
  };
}
