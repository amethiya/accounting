import {
  SALES_SERIES_KEY,
  computeCreditLine,
  computeCreditTotals,
  narrationFor,
  nudgeToTarget,
  remainingGrossOf,
  splitGrossAcrossLines,
  stockQuantityOf,
  type CreateCreditNoteBody,
  type CreditNoteBody,
  type CreditNoteKind,
  type SalesIssue,
  type SettlePrefill,
  type SalesPostBody,
  type SalesVoidBody,
  type ValidationCode,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as creditRepo from './sales.credit-notes.repository.js';
import * as repo from './sales.documents.repository.js';
import * as core from './sales.documents.service.js';
import { lockSourceDocuments, remainingForSourceLines } from './sales.links.js';
import type { SalesCtx, SalesTypeSpec } from './sales.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { registerVoucherSource } from '../accounting/accounting.service.js';
import * as inventoryService from '../inventory/inventory.service.js';
import { registerStockSource } from '../inventory/inventory.service.js';
import * as reviewService from '../review/review.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * T-1305: credit notes (sales returns and value adjustments). Always against ONE posted invoice
 * (D1); the customer, place of supply, tax regime, pricing mode, sales ledger and supplier
 * snapshot are copied from it and cannot be set by the body. The amounts are a share of the
 * invoice's own (`computeCreditLine`, D3), so credits can never exceed the invoice. The only
 * writers of a credit-note voucher and of `sales_return_in` stock are here, both through the
 * single posting paths (`accountingService.postVoucher`, `inventoryService.recordMovements`).
 */

const SOURCE = (id: string) => ({ module: 'sales', type: 'credit_note', id });
const fixed4 = (v: string): string => new Decimal(v).toFixed(4);
const ZERO = new Decimal(0);

// A credit-note voucher belongs to sales: accounting routes cannot edit, void or reverse it (T-0801 D13).
registerVoucherSource('credit_note', { ownerModule: 'sales' });
// The stock ledger resolves a movement's document number through the owner (T-1201 D9).
registerStockSource('credit_note', {
  ownerModule: 'sales',
  documentNumbers: (client, companyId, ids) => repo.documentNumbers(client, companyId, 'credit_note', ids),
  partyNames: repo.partyNames,
});

// ------------------------------------------------------------------ validation

/**
 * D2 and D1 checks, read-only (the caller locked the invoice where it matters). `mode: 'post'`
 * (submit, post) makes an over-credit and a missing reason blocking; a draft only warns.
 */
async function validateCreditNote(ctx: SalesCtx, headerArg: unknown, mode: 'draft' | 'post'): Promise<{ blocking: SalesIssue[]; warnings: SalesIssue[] }> {
  const header = headerArg as repo.HeaderRow;
  const blocking: SalesIssue[] = [];
  const warnings: SalesIssue[] = [];
  const overCredit = mode === 'post' ? blocking : warnings;

  const invoice = header.originalInvoiceId ? await repo.findHeader(ctx.client, ctx.companyId, header.originalInvoiceId) : null;
  if (!invoice || invoice.docType !== 'sales_invoice' || invoice.status !== 'posted' || invoice.customerId !== header.customerId) {
    blocking.push({ code: 'SALES_CREDIT_NOTE_INVOICE_INVALID' });
    return { blocking, warnings };
  }
  if (header.date < invoice.date) blocking.push({ code: 'SALES_CREDIT_NOTE_DATE_BEFORE_INVOICE' });
  if (mode === 'post' && !header.reason?.trim()) blocking.push({ code: 'SALES_CREDIT_NOTE_REASON_REQUIRED' });

  const lines = await repo.listLines(ctx.client, ctx.companyId, header.id);
  const invoiceLines = new Map((await repo.listLines(ctx.client, ctx.companyId, invoice.id)).map((l) => [l.id, l]));
  const credited = await creditRepo.creditedByInvoiceLine(ctx.client, ctx.companyId, [...invoiceLines.keys()], header.id);
  const freeLeft = await remainingForSourceLines(ctx.client, ctx.companyId, [...invoiceLines.keys()], { excludeDocumentId: header.id });
  // Several lines of this note may take from one invoice line: they share what is left.
  const taken = new Map<string, { quantity: Decimal; taxable: Decimal }>();
  for (const line of lines) {
    const source = line.sourceLineId ? invoiceLines.get(line.sourceLineId) : undefined;
    if (!source || !line.sourceLineId) {
      blocking.push({ code: 'SALES_CREDIT_NOTE_LINE_MISMATCH', params: { lineNo: line.lineNo }, lineNo: line.lineNo });
      continue;
    }
    const before = creditRepo.creditedOf(credited, line.sourceLineId);
    const already = taken.get(line.sourceLineId) ?? { quantity: ZERO, taxable: ZERO };
    if (line.quantity !== null && source.quantity !== null) {
      const left = new Decimal(source.quantity).minus(before.quantity).minus(already.quantity);
      if (new Decimal(line.quantity).gt(left)) {
        overCredit.push({ code: 'SALES_CREDIT_NOTE_EXCEEDS_INVOICE', params: { lineNo: line.lineNo, remaining: Decimal.max(left, 0).toFixed() }, lineNo: line.lineNo });
      }
    }
    // T-6603: no more free goods come back than went out.
    const free = freeLeft.get(line.sourceLineId)?.free ?? ZERO;
    if (new Decimal(line.freeQuantity).gt(free) && !overCredit.some((i) => i.lineNo === line.lineNo)) {
      overCredit.push({ code: 'SALES_CREDIT_NOTE_EXCEEDS_INVOICE', params: { lineNo: line.lineNo, remaining: Decimal.max(free, 0).toFixed() }, lineNo: line.lineNo });
    }
    freeLeft.set(line.sourceLineId, { quantity: null, taxable: ZERO, free: free.minus(line.freeQuantity) });
    const leftTaxable = new Decimal(source.taxableAmount).minus(before.taxable).minus(already.taxable);
    if (new Decimal(line.taxableAmount).gt(leftTaxable) && !overCredit.some((i) => i.lineNo === line.lineNo)) {
      overCredit.push({ code: 'SALES_CREDIT_NOTE_EXCEEDS_INVOICE', params: { lineNo: line.lineNo, remaining: Decimal.max(leftTaxable, 0).toFixed(2) }, lineNo: line.lineNo });
    }
    taken.set(line.sourceLineId, {
      quantity: already.quantity.plus(line.quantity ?? 0),
      taxable: already.taxable.plus(line.taxableAmount),
    });
  }
  return { blocking, warnings };
}

export const CREDIT_NOTE_SPEC: SalesTypeSpec = {
  docType: 'credit_note',
  seriesKey: SALES_SERIES_KEY.credit_note,
  feature: null,
  requiresGstin: true,
  headerFields: { dueDate: false, salesLedger: true, validUntil: false },
  requiresPositiveTotal: true,
  direction: 'return',
  stock: { kind: 'sales_return_in', direction: 'in' },
  creditLimit: false,
  reviewType: 'credit_note',
  validate: validateCreditNote,
};

// --------------------------------------------------------------------- prepare

async function loadInvoice(ctx: SalesCtx, invoiceId: string, lock: boolean): Promise<{ invoice: repo.HeaderRow; lines: repo.LineRow[] }> {
  const invoice = await repo.findHeader(ctx.client, ctx.companyId, invoiceId, lock);
  if (!invoice || invoice.docType !== 'sales_invoice') throw new AppError('SALES_DOCUMENT_NOT_FOUND');
  return { invoice, lines: await repo.listLines(ctx.client, ctx.companyId, invoiceId) };
}

const required = (index: number, field: string, code: ValidationCode): AppError =>
  new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { [`lines.${index}.${field}`]: [{ code }] } });

/**
 * D1-D3: build the header and lines of a credit note from the invoice and the body. The body
 * carries inputs only (invoice line, quantity or amount, description, godown); every amount
 * stored here is the server's. Lines are computed in order, each seeing what the lines before it
 * took, so the whole-remaining rule (D3) holds inside one note too.
 */
async function prepare(
  ctx: SalesCtx,
  invoice: repo.HeaderRow,
  invoiceLines: repo.LineRow[],
  body: CreditNoteBody,
  env: Awaited<ReturnType<typeof core.loadEnvironment>>,
  excludeDocumentId: string | undefined,
  opts: { allowEmpty?: boolean } = {},
): Promise<core.Prepared> {
  if (!invoice.supplierStateCode) throw new AppError('SALES_COMPANY_STATE_REQUIRED');
  if (body.date < invoice.date) throw new AppError('SALES_CREDIT_NOTE_DATE_BEFORE_INVOICE');
  if (!opts.allowEmpty && body.lines.length < 1) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { lines: [{ code: 'TOO_FEW' }] } });
  }

  const byId = new Map(invoiceLines.map((l) => [l.id, l]));
  const credited = await creditRepo.creditedByInvoiceLine(ctx.client, ctx.companyId, [...byId.keys()], excludeDocumentId);

  // Godowns: validated like an invoice's (active; the default one unless multi-godown is on).
  const wanted = body.lines.map((l) => l.godownId).filter((x): x is string => !!x);
  const godowns = new Map((await inventoryService.getGodownsByIds(ctx, wanted)).map((g) => [g.id, g]));
  const defaultGodown = env.inventoryEnabled ? await inventoryService.getDefaultGodown(ctx) : null;

  const lots =
    body.kind === 'return'
      ? await inventoryService.cleanLots(ctx, body.lines.map((l) => ({ itemId: byId.get(l.sourceLineId)?.itemId ?? '', quantity: stockQuantityOf({ quantity: l.quantity ?? null, freeQuantity: l.freeQuantity, unitFactor: byId.get(l.sourceLineId)?.unitFactor }).toFixed(4), lots: l.lots })))
      : [];

  const taxCtx = { supplierStateCode: invoice.supplierStateCode, placeOfSupply: invoice.placeOfSupply, pricesIncludeTax: invoice.pricesIncludeTax };
  const running = new Map<string, ReturnType<typeof creditRepo.creditedOf>>();
  const computed: ReturnType<typeof computeCreditLine>[] = [];
  const lines: repo.LineWrite[] = body.lines.map((input, i) => {
    const lineNo = i + 1;
    const source = byId.get(input.sourceLineId);
    if (!source) throw new AppError('SALES_CREDIT_NOTE_LINE_MISMATCH', { lineNo });
    const before = running.get(source.id) ?? creditRepo.creditedOf(credited, source.id);

    let result: ReturnType<typeof computeCreditLine>;
    if (body.kind === 'return') {
      if (input.quantity === undefined) throw required(i, 'quantity', 'REQUIRED');
      if (input.amount !== undefined) throw required(i, 'amount', 'UNKNOWN_FIELD');
      if (source.quantity === null) throw new AppError('SALES_CREDIT_NOTE_LINE_MISMATCH', { lineNo });
      result = computeCreditLine(taxCtx, { kind: 'return', quantity: fixed4(input.quantity), invoice: source, credited: before });
    } else {
      if (input.amount === undefined) throw required(i, 'amount', 'REQUIRED');
      if (input.quantity !== undefined) throw required(i, 'quantity', 'UNKNOWN_FIELD');
      if (!new Decimal(input.amount).gt(0)) throw required(i, 'amount', 'TOO_SMALL');
      result = computeCreditLine(taxCtx, { kind: 'adjustment', amount: input.amount, invoice: source, credited: before });
    }
    computed.push(result);
    running.set(
      source.id,
      creditRepo.addCredited(before, {
        quantity: body.kind === 'return' ? fixed4(input.quantity!) : null,
        taxable: result.taxableAmount,
        cgst: result.cgstAmount,
        sgst: result.sgstAmount,
        igst: result.igstAmount,
        cess: result.cessAmount,
      }),
    );

    let godownId: string | null = null;
    if (body.kind === 'return' && source.itemType === 'goods' && input.godownId) {
      const g = godowns.get(input.godownId);
      if (!env.inventoryEnabled || !g || g.status !== 'active' || (!env.multiGodown && !g.isDefault)) throw new AppError('SALES_GODOWN_INVALID', { lineNo });
      godownId = g.id;
    } else if (input.godownId) {
      throw new AppError('SALES_GODOWN_INVALID', { lineNo });
    }

    const isReturn = body.kind === 'return';
    return {
      lineNo,
      lineKind: isReturn ? 'quantity' : 'value',
      itemId: source.itemId,
      itemName: source.itemName,
      itemType: source.itemType,
      description: input.description?.length ? input.description : source.description,
      hsnCode: source.hsnCode,
      unit: source.unit,
      unitFactor: source.unitFactor,
      freeQuantity: isReturn ? fixed4(input.freeQuantity ?? '0') : '0',
      godownId,
      quantity: isReturn ? fixed4(input.quantity!) : null,
      rate: isReturn ? source.rate : null,
      discountKind: null,
      discountValue: null,
      grossAmount: result.grossAmount,
      discountAmount: result.discountAmount,
      taxableAmount: result.taxableAmount,
      taxRateId: source.taxRateId,
      taxRate: new Decimal(source.taxRate).toFixed(4),
      cessRate: new Decimal(source.cessRate).toFixed(4),
      cgstRate: new Decimal(result.cgstRate).toFixed(4),
      sgstRate: new Decimal(result.sgstRate).toFixed(4),
      igstRate: new Decimal(result.igstRate).toFixed(4),
      cgstAmount: result.cgstAmount,
      sgstAmount: result.sgstAmount,
      igstAmount: result.igstAmount,
      cessAmount: result.cessAmount,
      lineTotal: result.lineTotal,
      sourceDocumentId: invoice.id,
      sourceLineId: source.id,
      lots: lots[i] ?? [],
    };
  });

  const t = computeCreditTotals(computed, env.defaults.roundOff.enabled);
  const header: repo.HeaderWrite = {
    date: body.date,
    dueDate: null,
    validUntil: null,
    customerId: invoice.customerId,
    customerName: invoice.customerName,
    customerGstin: invoice.customerGstin,
    customerStateCode: invoice.customerStateCode,
    billingAddress: invoice.billingAddress,
    shipToName: invoice.shipToName,
    shipToAddress: invoice.shipToAddress,
    shipToStateCode: invoice.shipToStateCode,
    placeOfSupply: invoice.placeOfSupply,
    supplierStateCode: invoice.supplierStateCode,
    supplierGstin: invoice.supplierGstin,
    taxRegime: invoice.taxRegime,
    pricesIncludeTax: invoice.pricesIncludeTax,
    salesLedgerId: invoice.salesLedgerId,
    godownId: defaultGodown?.id ?? null,
    customerReference: null,
    customerReferenceDate: null,
    notes: narrationFor(await settingsService.getEntryRules(ctx.client, ctx.companyId, 'credit_note'), body.notes, { party: invoice.customerName, reference: invoice.number, date: body.date }),
    terms: null,
    creditNoteKind: body.kind,
    originalInvoiceId: invoice.id,
    reason: body.reason?.length ? body.reason : null,
    grossTotal: t.grossTotal,
    discountTotal: t.discountTotal,
    taxableTotal: t.taxableTotal,
    cgstTotal: t.cgstTotal,
    sgstTotal: t.sgstTotal,
    igstTotal: t.igstTotal,
    cessTotal: t.cessTotal,
    roundOff: t.roundOff,
    grandTotal: t.grandTotal,
  };
  return { header, lines };
}

/**
 * T-4204 D2-D4: a short-payment adjustment note. The gross `settleAmount` is split across the
 * invoice lines by what is still creditable (`splitGrossAcrossLines`), the normal `prepare` computes
 * the GST, and a large line is nudged by a paisa (up to 3 times, `nudgeToTarget`) so the note total comes as
 * close to the target as rounding allows without ever exceeding it. The total compared is the final grandTotal (after round-off); `difference` is what is left of the target.
 */
async function prepareSettlement(
  ctx: SalesCtx,
  invoice: repo.HeaderRow,
  invoiceLines: repo.LineRow[],
  settleAmount: string,
  input: { date: string; reason: string | undefined },
  env: Awaited<ReturnType<typeof core.loadEnvironment>>,
): Promise<{ prepared: core.Prepared; prefill: NonNullable<SettlePrefill> }> {
  const credited = await creditRepo.creditedByInvoiceLine(ctx.client, ctx.companyId, invoiceLines.map((l) => l.id));
  const splitLines = invoiceLines.map((l) => {
    const before = creditRepo.creditedOf(credited, l.id);
    return {
      id: l.id,
      remainingTaxable: Decimal.max(new Decimal(l.taxableAmount).minus(before.taxable), 0).toFixed(2),
      taxable: l.taxableAmount,
      taxTotal: new Decimal(l.cgstAmount).plus(l.sgstAmount).plus(l.igstAmount).plus(l.cessAmount).toFixed(2),
    };
  });
  const target = new Decimal(settleAmount);
  // Round-off moves the final total in whole rupees, so aim at the highest whole rupee not above the target (never over-credit).
  const nudgeTarget = env.defaults.roundOff.enabled && target.gte(1) ? target.floor() : target;
  const split = splitGrossAcrossLines(splitLines, nudgeTarget.toFixed(2));
  if (new Decimal(settleAmount).gt(remainingGrossOf(splitLines)) || split.shares.length === 0) {
    throw new AppError('SALES_CREDIT_NOTE_EXCEEDS_INVOICE', { lineNo: 0, remaining: remainingGrossOf(splitLines) });
  }

  const caps = new Map(splitLines.map((l) => [l.id, l.remainingTaxable]));
  const nudged = await nudgeToTarget<core.Prepared>({
    shares: split.shares,
    caps,
    target: nudgeTarget.toFixed(2),
    evaluate: async (taxables) => {
      const prepared = await prepare(
        ctx,
        invoice,
        invoiceLines,
        { date: input.date, kind: 'adjustment', reason: input.reason, lines: taxables.map((x) => ({ sourceLineId: x.id, amount: x.taxable })) },
        env,
        undefined,
      );
      return { total: new Decimal(prepared.header.grandTotal ?? '0').toFixed(2), result: prepared };
    },
  });
  if (!nudged) throw new AppError('SALES_CREDIT_NOTE_EXCEEDS_INVOICE', { lineNo: 0, remaining: remainingGrossOf(splitLines) });
  return { prepared: nudged.result, prefill: { target: target.toFixed(2), total: nudged.total, difference: target.minus(nudged.total).toFixed(2) } };
}

// ---------------------------------------------------------------------- writes

/** D4: `POST /sales/invoices/:id/credit-note`. A return is prefilled with every line's remaining quantity; an adjustment starts empty. */
export async function createFromInvoice(ctx: SalesCtx, invoiceId: string, body: CreateCreditNoteBody): Promise<{ id: string; prefill: SettlePrefill }> {
  const { invoice, lines: invoiceLines } = await loadInvoice(ctx, invoiceId, true);
  if (invoice.status !== 'posted') throw new AppError('SALES_CREDIT_NOTE_INVOICE_INVALID');
  const env = await core.loadEnvironment(ctx);
  const date = env.today > invoice.date ? env.today : invoice.date;

  const lines: CreditNoteBody['lines'] = [];
  if (body.kind === 'return') {
    const freeLeft = await remainingForSourceLines(ctx.client, ctx.companyId, invoiceLines.map((l) => l.id));
    const credited = await creditRepo.creditedByInvoiceLine(ctx.client, ctx.companyId, invoiceLines.map((l) => l.id));
    const challan = await creditRepo.challanGodowns(ctx.client, ctx.companyId, invoiceLines.map((l) => l.id));
    const candidates = invoiceLines.map((l) => ({ line: l, godownId: l.godownId ?? challan.get(l.id) ?? null }));
    const godowns = new Map((await inventoryService.getGodownsByIds(ctx, candidates.map((c) => c.godownId).filter((x): x is string => !!x))).map((g) => [g.id, g]));
    for (const { line, godownId } of candidates) {
      if (line.quantity === null) continue;
      const before = creditRepo.creditedOf(credited, line.id);
      const left = new Decimal(line.quantity).minus(before.quantity);
      if (!left.gt(0) || !new Decimal(line.taxableAmount).minus(before.taxable).gt(0)) continue;
      const g = godownId ? godowns.get(godownId) : undefined;
      // A godown that is no longer usable falls back to the default one at posting, so the click never fails on it.
      const usable = env.inventoryEnabled && line.itemType === 'goods' && g && g.status === 'active' && (env.multiGodown || g.isDefault);
      const free = Decimal.max(freeLeft.get(line.id)?.free ?? 0, 0).toFixed(4);
      const lots = inventoryService.carryLots(line.lots, stockQuantityOf({ quantity: left.toFixed(4), freeQuantity: free, unitFactor: line.unitFactor }));
      lines.push({ sourceLineId: line.id, quantity: left.toFixed(4), freeQuantity: free, ...(usable ? { godownId } : {}), ...(lots.length > 0 ? { lots } : {}) });
    }
    if (lines.length === 0) throw new AppError('SALES_CREDIT_NOTE_EXCEEDS_INVOICE', { lineNo: 0, remaining: '0' });
  }

  let prefill: SettlePrefill = null;
  let prepared: core.Prepared;
  if (body.settleAmount !== undefined) {
    const settled = await prepareSettlement(ctx, invoice, invoiceLines, body.settleAmount, { date, reason: body.reason }, env);
    prepared = settled.prepared;
    prefill = settled.prefill;
  } else {
    prepared = await prepare(ctx, invoice, invoiceLines, { date, kind: body.kind, reason: body.reason, lines }, env, undefined, { allowEmpty: body.kind === 'adjustment' });
  }
  const { header, lines: lineWrites } = prepared;
  const id = await repo.insertHeader(ctx.client, ctx.companyId, { ...header, docType: 'credit_note', createdBy: ctx.actor.userId });
  await repo.insertLines(ctx.client, ctx.companyId, id, lineWrites);
  await core.audit(ctx, 'created', { id, docType: 'credit_note', number: null, date, customerId: invoice.customerId, grandTotal: header.grandTotal ?? '0.00' }, lineWrites.length, {
    originalInvoiceId: invoice.id,
    kind: body.kind,
  });
  return { id, prefill };
}

/** `PUT`: replaces every line of a draft at the version the caller saw. The invoice is locked first so the remaining check cannot race. */
export async function updateDraft(ctx: SalesCtx, id: string, body: CreditNoteBody, expectedVersion: number): Promise<void> {
  const current = await core.lockDocument(ctx, CREDIT_NOTE_SPEC, id);
  core.assertState(current, 'draft', 'edited', expectedVersion);
  if (!current.originalInvoiceId) throw new AppError('SALES_CREDIT_NOTE_INVOICE_INVALID');
  const { invoice, lines: invoiceLines } = await loadInvoice(ctx, current.originalInvoiceId, true);
  if (invoice.status !== 'posted') throw new AppError('SALES_CREDIT_NOTE_INVOICE_INVALID');
  const env = await core.loadEnvironment(ctx);
  const { header, lines } = await prepare(ctx, invoice, invoiceLines, body, env, id);
  await repo.deleteLines(ctx.client, ctx.companyId, id);
  await repo.insertLines(ctx.client, ctx.companyId, id, lines);
  await repo.updateHeader(ctx.client, ctx.companyId, id, header, ctx.actor.userId);
  await core.audit(ctx, 'updated', { id, docType: 'credit_note', number: current.number, date: body.date, customerId: invoice.customerId, grandTotal: header.grandTotal ?? '0.00' }, lines.length, {
    previousDate: current.date,
    kind: body.kind as CreditNoteKind,
  });
}

/**
 * D5: post a draft. Sequence, all in the request transaction: lock the note, then its invoice,
 * state and version, validate (remaining credit, reason, date), date and financial year,
 * number, voucher, stock, status. Any failure rolls back everything, including the number.
 * The caller (controller) has already checked `sales.approve`, the direct-post gate and
 * `confirmed: true`; the review adapter calls it for an approved item.
 */
export async function post(ctx: SalesCtx, id: string, body: Pick<SalesPostBody, 'expectedVersion'>): Promise<{ warnings: SalesIssue[] }> {
  const header = await core.lockDocument(ctx, CREDIT_NOTE_SPEC, id);
  core.assertState(header, 'draft', 'posted', body.expectedVersion);
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  if (header.originalInvoiceId) await lockSourceDocuments(ctx.client, ctx.companyId, [header.originalInvoiceId]);

  const env = await core.loadEnvironment(ctx);
  const issues = await core.validate(ctx, CREDIT_NOTE_SPEC, header, lines, 'post', env);
  core.throwFirstBlocking(issues);

  const { financialYear } = await accountingService.assertDocumentDate(ctx, header.date);
  const assigned = await core.allocateNumber(ctx, CREDIT_NOTE_SPEC, header, financialYear);

  const ledgers = await core.ledgersFor(ctx, header, env);
  const built = core.voucherFor(header, ledgers, 'return');
  const voucher = await accountingService.postVoucher(
    ctx,
    {
      ...built,
      reference: assigned.number,
      referenceDate: header.date,
      narration: null,
      source: SOURCE(id),
      numbering: { assigned },
    },
    { makerUserId: header.createdBy, approvedBy: ctx.actor.userId },
  );

  // The movement gives its own stock warnings below.
  const warnings: SalesIssue[] = issues.warnings.filter((w) => !w.code.startsWith('STOCK_'));
  if (env.inventoryEnabled && header.creditNoteKind === 'return') {
    const movement = await core.stockLinesOf(ctx, CREDIT_NOTE_SPEC, header, lines);
    if (movement.length > 0) {
      // unit_cost stays NULL: valued at the current unit cost on that date (Q-SAL-12 A).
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
  await core.audit(ctx, 'posted', { ...header, number: assigned.number }, lines.length, { voucherNumber: voucher.number, originalInvoiceId: header.originalInvoiceId });
  return { warnings };
}

/**
 * D6: void (cancel) a posted credit note. The voucher and the stock movements are voided, the
 * number stays in the series, and the invoice's remaining quantities and values are restored
 * (they count live credit notes only). The caller checked `sales.delete` and the practice gate.
 */
export async function voidCreditNote(ctx: SalesCtx, id: string, body: SalesVoidBody): Promise<{ warnings: SalesIssue[] }> {
  const header = await core.lockDocument(ctx, CREDIT_NOTE_SPEC, id);
  core.assertState(header, 'posted', 'voided', body.expectedVersion);
  if (!header.voucherId) throw new Error(`credit note ${id} is posted without a voucher.`);

  const [voucherRef] = await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.voucherId]);
  if (!voucherRef) throw new Error(`voucher ${header.voucherId} of credit note ${id} is missing.`);
  await accountingService.voidVoucher(ctx, header.voucherId, { expectedVersion: voucherRef.version, reason: body.reason, viaSourceModule: 'sales' });

  const voided = await inventoryService.voidMovements(ctx, SOURCE(id), body.reason);
  await repo.markVoided(ctx.client, ctx.companyId, id, ctx.actor.userId, body.reason);
  if (await reviewService.getReviewHead(ctx.client, ctx.companyId, 'credit_note', id)) {
    await reviewService.markVoided(ctx, 'credit_note', id, body.reason);
  }
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  await core.audit(ctx, 'voided', header, lines.length, { reason: body.reason });
  return { warnings: voided.warnings.map((w) => ({ code: w.code, params: w.params })) };
}
