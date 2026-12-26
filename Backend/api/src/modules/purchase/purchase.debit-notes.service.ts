import {
  PURCHASE_SERIES_KEY,
  computeCreditLine,
  narrationFor,
  nudgeToTarget,
  remainingGrossOf,
  splitGrossAcrossLines,
  stockQuantityOf,
  summarizePurchaseLines,
  type CreateDebitNoteBody,
  type DebitNoteBody,
  type PurchaseIssue,
  type PurchaseVoidBody,
  type SettlePrefill,
  type ValidationCode,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as debitRepo from './purchase.debit-notes.repository.js';
import * as repo from './purchase.documents.repository.js';
import * as core from './purchase.documents.service.js';
import { lockSourceDocuments, remainingForSourceLines } from './purchase.links.js';
import type { PurchaseCtx, PurchaseTypeSpec } from './purchase.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { registerVoucherSource } from '../accounting/accounting.service.js';
import * as inventoryService from '../inventory/inventory.service.js';
import { registerStockSource } from '../inventory/inventory.service.js';
import * as reviewService from '../review/review.service.js';
import * as settingsService from '../settings/settings.service.js';
import './purchase.posting.js';

/**
 * T-1405: debit notes (purchase returns and value adjustments). Always against ONE posted bill (D1);
 * the supplier, place of supply, tax regime, pricing mode, purchase ledger, round-off flag and the
 * supplier and recipient snapshots are copied from it and cannot be set by the body. Each line
 * copies its bill line's tax rates, reverse-charge flag and ITC eligibility (D2). Amounts are a share
 * of the bill's own (`computeCreditLine`, D3), then split into ITC and cost tax by
 * `summarizePurchaseLines`, so debits can never exceed the bill. The only writers of a debit-note
 * voucher and of `purchase_return_out` stock are here, both through the single posting paths
 * (`accountingService.postVoucher`, `inventoryService.recordMovements`).
 */

const SOURCE = (id: string) => ({ module: 'purchase', type: 'debit_note', id });
const fixed4 = (v: string): string => new Decimal(v).toFixed(4);
const ZERO = new Decimal(0);

// A debit-note voucher belongs to purchase: accounting routes cannot edit, void or reverse it (T-0801 D13).
registerVoucherSource('debit_note', { ownerModule: 'purchase' });
// The stock ledger resolves a movement's document number through the owner (T-1201 D9).
registerStockSource('debit_note', {
  ownerModule: 'purchase',
  documentNumbers: (client, companyId, ids) => repo.documentNumbers(client, companyId, 'debit_note', ids),
  partyNames: repo.partyNames,
});

// ------------------------------------------------------------------ validation

/**
 * D1 and D2 checks, read-only. `mode: 'post'` (submit, post) makes an over-debit and a missing reason
 * blocking, counts posted debit notes only, and locks the bill first so two notes cannot both take
 * what is left; a draft only warns and counts every live note.
 */
async function validateDebitNote(ctx: PurchaseCtx, headerArg: unknown, mode: 'draft' | 'post'): Promise<{ blocking: PurchaseIssue[]; warnings: PurchaseIssue[] }> {
  const header = headerArg as repo.HeaderRow;
  const blocking: PurchaseIssue[] = [];
  const warnings: PurchaseIssue[] = [];
  const overDebit = mode === 'post' ? blocking : warnings;

  const probe = header.originalBillId ? await repo.findHeader(ctx.client, ctx.companyId, header.originalBillId) : null;
  if (!probe || probe.docType !== 'purchase_bill' || probe.status !== 'posted' || probe.supplierId !== header.supplierId) {
    blocking.push({ code: 'PURCHASE_DEBIT_NOTE_BILL_INVALID' });
    return { blocking, warnings };
  }
  if (mode === 'post') await lockSourceDocuments(ctx.client, ctx.companyId, [probe.id]);
  const bill = probe;
  if (header.date < bill.date) blocking.push({ code: 'PURCHASE_DEBIT_NOTE_DATE_BEFORE_BILL' });
  if (mode === 'post' && !header.reason?.trim()) blocking.push({ code: 'PURCHASE_DEBIT_NOTE_REASON_REQUIRED' });

  const lines = await repo.listLines(ctx.client, ctx.companyId, header.id);
  const billLines = new Map((await repo.listLines(ctx.client, ctx.companyId, bill.id)).map((l) => [l.id, l]));
  const debited = await debitRepo.debitedByBillLine(ctx.client, ctx.companyId, [...billLines.keys()], { excludeDocumentId: header.id, finalOnly: mode === 'post' });
  const freeLeft = await remainingForSourceLines(ctx.client, ctx.companyId, [...billLines.keys()], { excludeDocumentId: header.id, finalOnly: mode === 'post' });
  // Several lines of this note may take from one bill line: they share what is left.
  const taken = new Map<string, { quantity: Decimal; taxable: Decimal }>();
  for (const line of lines) {
    const source = line.sourceLineId ? billLines.get(line.sourceLineId) : undefined;
    if (!source || !line.sourceLineId) {
      blocking.push({ code: 'PURCHASE_DEBIT_NOTE_LINE_MISMATCH', params: { lineNo: line.lineNo }, lineNo: line.lineNo });
      continue;
    }
    const before = debitRepo.debitedOf(debited, line.sourceLineId);
    const already = taken.get(line.sourceLineId) ?? { quantity: ZERO, taxable: ZERO };
    if (line.quantity !== null && source.quantity !== null) {
      const left = new Decimal(source.quantity).minus(before.quantity).minus(already.quantity);
      if (new Decimal(line.quantity).gt(left)) {
        overDebit.push({ code: 'PURCHASE_DEBIT_NOTE_EXCEEDS_BILL', params: { lineNo: line.lineNo, remaining: Decimal.max(left, 0).toFixed() }, lineNo: line.lineNo });
      }
    }
    // T-6603: no more free goods come back than went out.
    const free = freeLeft.get(line.sourceLineId)?.free ?? ZERO;
    if (new Decimal(line.freeQuantity).gt(free) && !overDebit.some((i) => i.lineNo === line.lineNo)) {
      overDebit.push({ code: 'PURCHASE_DEBIT_NOTE_EXCEEDS_BILL', params: { lineNo: line.lineNo, remaining: Decimal.max(free, 0).toFixed() }, lineNo: line.lineNo });
    }
    freeLeft.set(line.sourceLineId, { quantity: null, taxable: ZERO, free: free.minus(line.freeQuantity) });
    const leftTaxable = new Decimal(source.taxableAmount).minus(before.taxable).minus(already.taxable);
    if (new Decimal(line.taxableAmount).gt(leftTaxable) && !overDebit.some((i) => i.lineNo === line.lineNo)) {
      overDebit.push({ code: 'PURCHASE_DEBIT_NOTE_EXCEEDS_BILL', params: { lineNo: line.lineNo, remaining: Decimal.max(leftTaxable, 0).toFixed(2) }, lineNo: line.lineNo });
    }
    taken.set(line.sourceLineId, {
      quantity: already.quantity.plus(line.quantity ?? 0),
      taxable: already.taxable.plus(line.taxableAmount),
    });
  }
  return { blocking, warnings };
}

export const DEBIT_NOTE_SPEC: PurchaseTypeSpec = {
  docType: 'debit_note',
  seriesKey: PURCHASE_SERIES_KEY.debit_note,
  feature: null,
  headerFields: { supplierBill: false, dueDate: false, purchaseLedger: true, orderFields: false },
  requiresPositiveTotal: true,
  direction: 'return',
  stock: { kind: 'purchase_return_out', direction: 'out' },
  reviewType: 'debit_note',
  validate: validateDebitNote,
};

// --------------------------------------------------------------------- prepare

async function loadBill(ctx: PurchaseCtx, billId: string, lock: boolean): Promise<{ bill: repo.HeaderRow; lines: repo.LineRow[] }> {
  const bill = await repo.findHeader(ctx.client, ctx.companyId, billId, lock);
  if (!bill || bill.docType !== 'purchase_bill') throw new AppError('PURCHASE_DOCUMENT_NOT_FOUND');
  return { bill, lines: await repo.listLines(ctx.client, ctx.companyId, billId) };
}

const required = (index: number, field: string, code: ValidationCode): AppError =>
  new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { [`lines.${index}.${field}`]: [{ code }] } });

/**
 * D1-D3: build the header and lines of a debit note from the bill and the body. The body carries
 * inputs only (bill line, quantity or amount, description, godown); every amount stored here is the
 * server's. Lines are computed in order, each seeing what the lines before it took, so the
 * whole-remaining rule (T-1305 D3) holds inside one note too.
 */
async function prepare(
  ctx: PurchaseCtx,
  bill: repo.HeaderRow,
  billLines: repo.LineRow[],
  body: DebitNoteBody,
  env: core.Environment,
  excludeDocumentId: string | undefined,
  opts: { allowEmpty?: boolean } = {},
): Promise<core.Prepared> {
  if (body.date < bill.date) throw new AppError('PURCHASE_DEBIT_NOTE_DATE_BEFORE_BILL');
  if (!opts.allowEmpty && body.lines.length < 1) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { lines: [{ code: 'TOO_FEW' }] } });
  }

  const byId = new Map(billLines.map((l) => [l.id, l]));
  const debited = await debitRepo.debitedByBillLine(ctx.client, ctx.companyId, [...byId.keys()], excludeDocumentId ? { excludeDocumentId } : {});

  // Godowns: validated like a bill's (active; the default one unless multi-godown is on).
  const wanted = body.lines.map((l) => l.godownId).filter((x): x is string => !!x);
  const godowns = new Map((await inventoryService.getGodownsByIds(ctx, wanted)).map((g) => [g.id, g]));
  const defaultGodown = env.inventoryEnabled ? await inventoryService.getDefaultGodown(ctx) : null;

  const lots =
    body.kind === 'return'
      ? await inventoryService.cleanLots(ctx, body.lines.map((l) => ({ itemId: byId.get(l.sourceLineId)?.itemId ?? '', quantity: stockQuantityOf({ quantity: l.quantity ?? null, freeQuantity: l.freeQuantity, unitFactor: byId.get(l.sourceLineId)?.unitFactor }).toFixed(4), lots: l.lots })))
      : [];

  const taxCtx = { supplierStateCode: bill.supplierStateCode, placeOfSupply: bill.placeOfSupply, pricesIncludeTax: bill.pricesIncludeTax };
  const running = new Map<string, ReturnType<typeof debitRepo.debitedOf>>();
  const computed: ReturnType<typeof computeCreditLine>[] = [];
  const sources: repo.LineRow[] = [];
  for (const [i, input] of body.lines.entries()) {
    const lineNo = i + 1;
    const source = byId.get(input.sourceLineId);
    if (!source) throw new AppError('PURCHASE_DEBIT_NOTE_LINE_MISMATCH', { lineNo });
    const before = running.get(source.id) ?? debitRepo.debitedOf(debited, source.id);

    let result: ReturnType<typeof computeCreditLine>;
    if (body.kind === 'return') {
      if (input.quantity === undefined) throw required(i, 'quantity', 'REQUIRED');
      if (input.amount !== undefined) throw required(i, 'amount', 'UNKNOWN_FIELD');
      if (source.quantity === null) throw new AppError('PURCHASE_DEBIT_NOTE_LINE_MISMATCH', { lineNo });
      result = computeCreditLine(taxCtx, { kind: 'return', quantity: fixed4(input.quantity), invoice: source, credited: before });
    } else {
      if (input.amount === undefined) throw required(i, 'amount', 'REQUIRED');
      if (input.quantity !== undefined) throw required(i, 'quantity', 'UNKNOWN_FIELD');
      if (!new Decimal(input.amount).gt(0)) throw required(i, 'amount', 'TOO_SMALL');
      result = computeCreditLine(taxCtx, { kind: 'adjustment', amount: input.amount, invoice: source, credited: before });
    }
    computed.push(result);
    sources.push(source);
    running.set(
      source.id,
      debitRepo.addDebited(before, {
        quantity: body.kind === 'return' ? fixed4(input.quantity!) : null,
        taxable: result.taxableAmount,
        cgst: result.cgstAmount,
        sgst: result.sgstAmount,
        igst: result.igstAmount,
        cess: result.cessAmount,
      }),
    );
  }

  // D3: the ITC / cost-tax split and the totals, one arithmetic for bills and debit notes (T-1401).
  const summary = summarizePurchaseLines(
    computed.map((c, i) => ({
      ...c,
      taxRate: sources[i]!.taxRate,
      cessRate: sources[i]!.cessRate,
      reverseCharge: sources[i]!.reverseCharge,
      itcEligibility: sources[i]!.itcEligibility,
      itemType: sources[i]!.itemType,
    })),
    { roundOff: bill.roundOffEnabled, recipientRegistered: !!bill.recipientGstin, regime: bill.taxRegime },
  );

  const isReturn = body.kind === 'return';
  const lines: repo.LineWrite[] = body.lines.map((input, i) => {
    const lineNo = i + 1;
    const source = sources[i]!;
    const result = computed[i]!;
    const split = summary.lines[i]!;

    let godownId: string | null = null;
    if (isReturn && source.itemType === 'goods' && input.godownId) {
      const g = godowns.get(input.godownId);
      if (!env.inventoryEnabled || !g || g.status !== 'active' || (!env.multiGodown && !g.isDefault)) throw new AppError('PURCHASE_GODOWN_INVALID', { lineNo });
      godownId = g.id;
    } else if (input.godownId) {
      throw new AppError('PURCHASE_GODOWN_INVALID', { lineNo });
    }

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
      // D2: the flags are the bill line's; the body cannot change them.
      reverseCharge: source.reverseCharge,
      itcEligibility: source.itcEligibility,
      itcAmount: split.itcAmount,
      costTaxAmount: split.costTaxAmount,
      // An outflow is valued by the stock engine at the current cost (Q-PUR-13 A).
      stockUnitCost: null,
      lineTotal: result.lineTotal,
      sourceDocumentId: bill.id,
      sourceLineId: source.id,
      lots: lots[i] ?? [],
    };
  });

  const t = summary.totals;
  const header: repo.HeaderWrite = {
    date: body.date,
    dueDate: null,
    expectedDate: null,
    supplierId: bill.supplierId,
    supplierName: bill.supplierName,
    supplierGstin: bill.supplierGstin,
    supplierStateCode: bill.supplierStateCode,
    supplierAddress: bill.supplierAddress,
    supplierBillNumber: null,
    supplierBillKey: null,
    supplierBillDate: null,
    supplierBillFyId: null,
    supplierBillTotal: null,
    recipientGstin: bill.recipientGstin,
    recipientStateCode: bill.recipientStateCode,
    placeOfSupply: bill.placeOfSupply,
    taxRegime: bill.taxRegime,
    pricesIncludeTax: bill.pricesIncludeTax,
    roundOffEnabled: bill.roundOffEnabled,
    purchaseLedgerId: bill.purchaseLedgerId,
    godownId: env.inventoryEnabled ? (bill.godownId ?? defaultGodown?.id ?? null) : null,
    supplierReference: null,
    notes: narrationFor(await settingsService.getEntryRules(ctx.client, ctx.companyId, 'debit_note'), body.notes, { party: bill.supplierName, reference: bill.supplierBillNumber, date: body.date }),
    terms: null,
    debitNoteKind: body.kind,
    originalBillId: bill.id,
    reason: body.reason?.length ? body.reason : null,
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

/**
 * T-4204 D2-D4: a short-payment adjustment debit note. The gross `settleAmount` is split across the
 * bill lines by what is still debitable (`splitGrossAcrossLines`), the normal `prepare` computes the
 * GST, and a large line is nudged by a paisa (up to 3 times, `nudgeToTarget`) so the total comes as close to the
 * target as rounding allows without exceeding it. `difference` is what is left of the target.
 */
async function prepareSettlement(
  ctx: PurchaseCtx,
  bill: repo.HeaderRow,
  billLines: repo.LineRow[],
  settleAmount: string,
  input: { date: string; reason: string | undefined },
  env: core.Environment,
): Promise<{ prepared: core.Prepared; prefill: NonNullable<SettlePrefill> }> {
  const debited = await debitRepo.debitedByBillLine(ctx.client, ctx.companyId, billLines.map((l) => l.id));
  const splitLines = billLines.map((l) => {
    const before = debitRepo.debitedOf(debited, l.id);
    return {
      id: l.id,
      remainingTaxable: Decimal.max(new Decimal(l.taxableAmount).minus(before.taxable), 0).toFixed(2),
      taxable: l.taxableAmount,
      taxTotal: new Decimal(l.cgstAmount).plus(l.sgstAmount).plus(l.igstAmount).plus(l.cessAmount).toFixed(2),
    };
  });
  const target = new Decimal(settleAmount);
  // Round-off moves the final total in whole rupees, so aim at the highest whole rupee not above the target (never over-credit).
  const nudgeTarget = bill.roundOffEnabled && target.gte(1) ? target.floor() : target;
  const split = splitGrossAcrossLines(splitLines, nudgeTarget.toFixed(2));
  if (new Decimal(settleAmount).gt(remainingGrossOf(splitLines)) || split.shares.length === 0) {
    throw new AppError('PURCHASE_DEBIT_NOTE_EXCEEDS_BILL', { lineNo: 0, remaining: remainingGrossOf(splitLines) });
  }

  const caps = new Map(splitLines.map((l) => [l.id, l.remainingTaxable]));
  const nudged = await nudgeToTarget<core.Prepared>({
    shares: split.shares,
    caps,
    target: nudgeTarget.toFixed(2),
    evaluate: async (taxables) => {
      const prepared = await prepare(
        ctx,
        bill,
        billLines,
        { date: input.date, kind: 'adjustment', reason: input.reason, lines: taxables.map((x) => ({ sourceLineId: x.id, amount: x.taxable })) },
        env,
        undefined,
      );
      return { total: new Decimal(prepared.header.grandTotal ?? '0').toFixed(2), result: prepared };
    },
  });
  if (!nudged) throw new AppError('PURCHASE_DEBIT_NOTE_EXCEEDS_BILL', { lineNo: 0, remaining: remainingGrossOf(splitLines) });
  return { prepared: nudged.result, prefill: { target: target.toFixed(2), total: nudged.total, difference: target.minus(nudged.total).toFixed(2) } };
}

// ---------------------------------------------------------------------- writes

/** D4: `POST /purchase/bills/:id/debit-note`. A return is prefilled with every line's remaining quantity; an adjustment starts empty. */
export async function createFromBill(ctx: PurchaseCtx, billId: string, body: CreateDebitNoteBody): Promise<{ id: string; prefill: SettlePrefill }> {
  const { bill, lines: billLines } = await loadBill(ctx, billId, true);
  if (bill.status !== 'posted') throw new AppError('PURCHASE_DEBIT_NOTE_BILL_INVALID');
  const env = await core.loadEnvironment(ctx);
  const date = env.today > bill.date ? env.today : bill.date;

  const lines: DebitNoteBody['lines'] = [];
  if (body.kind === 'return') {
    const freeLeft = await remainingForSourceLines(ctx.client, ctx.companyId, billLines.map((l) => l.id));
    const debited = await debitRepo.debitedByBillLine(ctx.client, ctx.companyId, billLines.map((l) => l.id));
    // The godown the goods went into: the bill line's, else the bill's own (D4); unusable ones fall back at posting.
    const candidates = billLines.map((l) => ({ line: l, godownId: l.godownId ?? bill.godownId ?? null }));
    const godowns = new Map((await inventoryService.getGodownsByIds(ctx, candidates.map((c) => c.godownId).filter((x): x is string => !!x))).map((g) => [g.id, g]));
    for (const { line, godownId } of candidates) {
      if (line.quantity === null) continue;
      const before = debitRepo.debitedOf(debited, line.id);
      const left = new Decimal(line.quantity).minus(before.quantity);
      if (!left.gt(0) || !new Decimal(line.taxableAmount).minus(before.taxable).gt(0)) continue;
      const g = godownId ? godowns.get(godownId) : undefined;
      const usable = env.inventoryEnabled && line.itemType === 'goods' && g && g.status === 'active' && (env.multiGodown || g.isDefault);
      const free = Decimal.max(freeLeft.get(line.id)?.free ?? 0, 0).toFixed(4);
      const lots = inventoryService.carryLots(line.lots, stockQuantityOf({ quantity: left.toFixed(4), freeQuantity: free, unitFactor: line.unitFactor }));
      lines.push({ sourceLineId: line.id, quantity: left.toFixed(4), freeQuantity: free, ...(usable ? { godownId } : {}), ...(lots.length > 0 ? { lots } : {}) });
    }
    if (lines.length === 0) throw new AppError('PURCHASE_DEBIT_NOTE_EXCEEDS_BILL', { lineNo: 0, remaining: '0' });
  }

  let prefill: SettlePrefill = null;
  let prepared: core.Prepared;
  if (body.settleAmount !== undefined) {
    const settled = await prepareSettlement(ctx, bill, billLines, body.settleAmount, { date, reason: body.reason }, env);
    prepared = settled.prepared;
    prefill = settled.prefill;
  } else {
    prepared = await prepare(ctx, bill, billLines, { date, kind: body.kind, reason: body.reason, lines }, env, undefined, { allowEmpty: body.kind === 'adjustment' });
  }
  const { header, lines: lineWrites } = prepared;
  const id = await repo.insertHeader(ctx.client, ctx.companyId, { ...header, docType: 'debit_note', createdBy: ctx.actor.userId });
  await repo.insertLines(ctx.client, ctx.companyId, id, lineWrites);
  await core.audit(ctx, 'created', { id, docType: 'debit_note', number: null, date, supplierId: bill.supplierId, grandTotal: header.grandTotal ?? '0.00' }, lineWrites.length, {
    originalBillId: bill.id,
    kind: body.kind,
  });
  return { id, prefill };
}

/** `PUT`: replaces every line of a draft at the version the caller saw. The bill is locked first so the remaining check cannot race. */
export async function updateDraft(ctx: PurchaseCtx, id: string, body: DebitNoteBody, expectedVersion: number): Promise<void> {
  const current = await core.lockDocument(ctx, DEBIT_NOTE_SPEC, id);
  core.assertState(current, 'draft', 'edited', expectedVersion);
  if (!current.originalBillId) throw new AppError('PURCHASE_DEBIT_NOTE_BILL_INVALID');
  const { bill, lines: billLines } = await loadBill(ctx, current.originalBillId, true);
  if (bill.status !== 'posted') throw new AppError('PURCHASE_DEBIT_NOTE_BILL_INVALID');
  const env = await core.loadEnvironment(ctx);
  const { header, lines } = await prepare(ctx, bill, billLines, body, env, id);
  await repo.deleteLines(ctx.client, ctx.companyId, id);
  await repo.insertLines(ctx.client, ctx.companyId, id, lines);
  await repo.updateHeader(ctx.client, ctx.companyId, id, header, ctx.actor.userId);
  await core.audit(ctx, 'updated', { id, docType: 'debit_note', number: current.number, date: body.date, supplierId: bill.supplierId, grandTotal: header.grandTotal ?? '0.00' }, lines.length, {
    previousDate: current.date,
    kind: body.kind,
  });
}

/**
 * D6: post a draft. Sequence, all in the request transaction: lock the note, then its bill, state and
 * version, validate (remaining debit, reason, date), date and financial year, number (unless
 * allocated on submit), voucher, stock, status. Any failure rolls back everything, including the
 * number. The caller (controller) has already checked `purchase.approve`, the direct-post gate and
 * `confirmed: true`; the review adapter calls it for an approved item.
 */
export async function post(ctx: PurchaseCtx, id: string, body: { expectedVersion: number }): Promise<{ warnings: PurchaseIssue[] }> {
  const header = await core.lockDocument(ctx, DEBIT_NOTE_SPEC, id);
  core.assertState(header, 'draft', 'posted', body.expectedVersion);
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  if (header.originalBillId) await lockSourceDocuments(ctx.client, ctx.companyId, [header.originalBillId]);

  const env = await core.loadEnvironment(ctx);
  const issues = await core.validate(ctx, DEBIT_NOTE_SPEC, header, lines, 'post', env);
  core.throwFirstBlocking(issues);

  const bill = header.originalBillId ? await repo.findHeader(ctx.client, ctx.companyId, header.originalBillId) : null;
  const { financialYear } = await accountingService.assertDocumentDate(ctx, header.date);
  const assigned = await core.allocateNumber(ctx, DEBIT_NOTE_SPEC, header, financialYear);

  const ledgers = await core.ledgersFor(ctx, header, lines, env);
  const built = core.voucherFor(header, lines, ledgers, 'return');
  const voucher = await accountingService.postVoucher(
    ctx,
    {
      ...built,
      // The supplier's bill the note answers (D6).
      reference: bill?.supplierBillNumber ?? null,
      referenceDate: bill?.supplierBillDate ?? null,
      narration: null,
      source: SOURCE(id),
      numbering: { assigned },
    },
    { makerUserId: header.createdBy, approvedBy: ctx.actor.userId },
  );

  // The engine reports negative stock when it records the movement, so the preview's warning is dropped.
  const warnings: PurchaseIssue[] = [...issues.warnings.filter((w) => !w.code.startsWith('STOCK_'))];
  if (env.inventoryEnabled && header.debitNoteKind === 'return') {
    const movement = await core.stockLinesOf(ctx, DEBIT_NOTE_SPEC, header, lines);
    if (movement.length > 0) {
      // unit_cost stays NULL: valued at the current unit cost on that date (Q-PUR-13 A); a shortfall is a warning.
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
    supplierBillFyId: null,
    voucherId: voucher.id,
    issuedBy: ctx.actor.userId,
    approvedBy: ctx.actor.userId,
    updatedBy: ctx.actor.userId,
  });
  await core.audit(ctx, 'posted', { ...header, number: assigned.number }, lines.length, { voucherNumber: voucher.number, originalBillId: header.originalBillId });
  return { warnings };
}

/**
 * D7: void (cancel) a posted debit note. The voucher and the stock movements are voided, the number
 * stays in the series, and the bill's remaining quantities and values are restored (they count live
 * debit notes only). The caller checked `purchase.delete` and the practice gate.
 */
export async function voidDebitNote(ctx: PurchaseCtx, id: string, body: PurchaseVoidBody): Promise<{ warnings: PurchaseIssue[] }> {
  const header = await core.lockDocument(ctx, DEBIT_NOTE_SPEC, id);
  core.assertState(header, 'posted', 'voided', body.expectedVersion);
  if (!header.voucherId) throw new Error(`debit note ${id} is posted without a voucher.`);

  const [voucherRef] = await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.voucherId]);
  if (!voucherRef) throw new Error(`voucher ${header.voucherId} of debit note ${id} is missing.`);
  await accountingService.voidVoucher(ctx, header.voucherId, { expectedVersion: voucherRef.version, reason: body.reason, viaSourceModule: 'purchase' });

  const voided = await inventoryService.voidMovements(ctx, SOURCE(id), body.reason);
  await repo.markVoided(ctx.client, ctx.companyId, id, ctx.actor.userId, body.reason);
  if (await reviewService.getReviewHead(ctx.client, ctx.companyId, 'debit_note', id)) {
    await reviewService.markVoided(ctx, 'debit_note' as never, id, body.reason);
  }
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  await core.audit(ctx, 'voided', header, lines.length, { reason: body.reason });
  return { warnings: voided.warnings.map((w) => ({ code: w.code, params: w.params })) };
}
