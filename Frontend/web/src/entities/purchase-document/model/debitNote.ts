import { computeCreditLine, summarizePurchaseLines } from '@books/shared';
import type { DebitNoteKind, LotPick, PurchaseDocumentDetail, PurchaseDocumentLineView, PurchaseLineSummaryInput, PurchaseTaxLineResult, PurchaseTaxTotals } from '@books/shared';

import type { FormErrors } from './form.js';
import { trimDecimal } from './form.js';
import type { DebitNoteWriteBody } from '../../../shared/api/purchase.js';
import { encodeFieldIssue } from '../../../shared/i18n/index.js';
import { lotsBody, lotsFromView } from '../../../shared/lib/lots.js';
import { compareMoney, completeTypedAmount, isPositiveMoney, normalizeDecimalInput, subMoney, sumMoney } from '../../../shared/lib/money.js';

/**
 * Debit note form logic (T-1414 D2). Pure functions over decimal STRINGS: the shared `computeCreditLine` for each line,
 * then `summarizePurchaseLines` for the ITC and reverse-charge split and the totals; `sumMoney`, `subMoney` and
 * `compareMoney` for the rest. The server recomputes every amount and wins.
 */

/** What this debit note already holds against one bill line. */
export interface DebitOwnTake {
  quantity: string;
  taxable: string;
  free: string;
}

/** The debit note's own saved lines, summed per bill line. */
export function debitOwnTakeBySource(doc: PurchaseDocumentDetail | undefined): Map<string, DebitOwnTake> {
  const out = new Map<string, DebitOwnTake>();
  for (const l of doc?.lines ?? []) {
    const id = l.source?.lineId;
    if (!id) continue;
    const prev = out.get(id) ?? { quantity: '0.0000', taxable: '0.00', free: '0.0000' };
    out.set(id, { quantity: sumMoney([prev.quantity, l.quantity ?? '0']), taxable: sumMoney([prev.taxable, l.taxableAmount]), free: sumMoney([prev.free, l.freeQuantity ?? '0']) });
  }
  return out;
}

export interface DebitRemaining {
  /** Null for a value line of the bill (no quantity). */
  quantity: string | null;
  taxable: string;
  /** What other live debit notes already took (not this one). */
  otherQuantity: string;
  otherTaxable: string;
}

/**
 * What is still debitable on a bill line: the bill's quantity and taxable value, less what every OTHER live debit note
 * took. The bill's `returnedQuantity` / `debitedTaxable` count live drafts too (this one included), so its own saved
 * take is added back.
 */
export function debitRemainingOf(line: PurchaseDocumentLineView, own: DebitOwnTake | undefined): DebitRemaining {
  const otherQuantity = subMoney(line.returnedQuantity ?? '0', own?.quantity ?? '0');
  const otherTaxable = subMoney(line.debitedTaxable ?? '0', own?.taxable ?? '0');
  const floor = (v: string): string => (v.startsWith('-') ? '0.00' : v);
  return {
    quantity: line.quantity === null ? null : floor(subMoney(line.quantity, otherQuantity)),
    taxable: floor(subMoney(line.taxableAmount, otherTaxable)),
    otherQuantity,
    otherTaxable,
  };
}

/** Free goods of the line that can still come back; "0" when it had none. */
export function debitFreeLeft(line: PurchaseDocumentLineView, own: DebitOwnTake | undefined): string {
  const left = subMoney(line.freeQuantity ?? '0', subMoney(line.returnedFree ?? '0', own?.free ?? '0'));
  return left.startsWith('-') ? '0' : left;
}

/** Return quantities: one entry per bill line, as typed. Zero or empty means the line is not returned. */
export interface DebitReturnRow {
  qty: string;
  /** Free goods that come back with it. */
  free: string;
  godownId: string;
  lots: LotPick[];
}

export interface DebitAdjustmentRow {
  key: string;
  lineId: string;
  amount: string;
}

let counter = 0;
export const newDebitAdjustmentRow = (lineId = ''): DebitAdjustmentRow => ({ key: `a${Date.now().toString(36)}${(counter += 1)}`, lineId, amount: '' });

export function debitReturnRowsFrom(doc: PurchaseDocumentDetail): Record<string, DebitReturnRow> {
  const rows: Record<string, DebitReturnRow> = {};
  for (const l of doc.lines) {
    const id = l.source?.lineId;
    if (!id || l.lineKind !== 'quantity' || rows[id]) continue;
    rows[id] = { qty: l.quantity ? trimDecimal(l.quantity) : '', free: isPositiveMoney(l.freeQuantity ?? '0') ? trimDecimal(l.freeQuantity ?? '') : '', godownId: l.godown?.id ?? '', lots: lotsFromView(l.lots) };
  }
  return rows;
}

export function debitAdjustmentRowsFrom(doc: PurchaseDocumentDetail): DebitAdjustmentRow[] {
  return doc.lines.filter((l) => l.lineKind === 'value' && l.source).map((l) => ({ ...newDebitAdjustmentRow(l.source?.lineId ?? ''), amount: trimDecimal(l.taxableAmount, 2) }));
}

/** A typed quantity or amount as a canonical positive decimal, or null when it is empty, zero or not a number. */
export function debitCanonicalPositive(raw: string, maxDp: number): string | null {
  const n = normalizeDecimalInput(completeTypedAmount(raw), maxDp);
  return n === null || n.startsWith('-') || !/[1-9]/.test(n) ? null : n;
}

/** Clamps a typed value to what is left: the field never holds more than Remaining. Returns the text to keep and whether it was cut. */
export function debitClampToRemaining(raw: string, remaining: string, maxDp: number): { value: string; clamped: boolean } {
  const n = normalizeDecimalInput(completeTypedAmount(raw), maxDp);
  if (n === null || n.startsWith('-')) return { value: raw, clamped: false };
  if (compareMoney(n, remaining) === 1) return { value: trimDecimal(remaining, maxDp === 2 ? 2 : 0), clamped: true };
  return { value: raw, clamped: false };
}

export interface DebitDraft {
  kind: DebitNoteKind;
  date: string;
  reason: string;
  notes: string;
  billLines: readonly PurchaseDocumentLineView[];
  own: ReadonlyMap<string, DebitOwnTake>;
  returns: Readonly<Record<string, DebitReturnRow>>;
  adjustments: readonly DebitAdjustmentRow[];
  multiGodown: boolean;
}

/** What each sent line was, in order, so a server `lineNo` can be mapped back to its row. */
export type DebitSentLine = { kind: 'return'; lineId: string } | { kind: 'adjustment'; key: string };

/** Client checks before a save; the server stays authoritative. Error keys: `return.<billLineId>`, `adj.<rowKey>.amount`, `adj.<rowKey>.line`. */
export function validateDebitNote(draft: DebitDraft, forSubmit: boolean): { body: DebitNoteWriteBody | null; errors: FormErrors; sent: DebitSentLine[] } {
  const errors: FormErrors = {};
  const sent: DebitSentLine[] = [];
  const lines: DebitNoteWriteBody['lines'] = [];
  const byId = new Map(draft.billLines.map((l) => [l.id, l]));
  if (!draft.date) errors['date'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (forSubmit && draft.reason.trim() === '') errors['reason'] = encodeFieldIssue({ code: 'REQUIRED' });

  if (draft.kind === 'return') {
    for (const line of draft.billLines) {
      const row = draft.returns[line.id];
      if (!row || row.qty.trim() === '') continue;
      const qty = debitCanonicalPositive(row.qty, 4);
      if (qty === null) {
        if (normalizeDecimalInput(completeTypedAmount(row.qty), 4) === null) errors[`return.${line.id}`] = encodeFieldIssue({ code: 'RATE_FORMAT_INVALID' });
        continue; // zero removes the row
      }
      const remaining = debitRemainingOf(line, draft.own.get(line.id)).quantity ?? '0';
      if (compareMoney(qty, remaining) === 1) errors[`return.${line.id}`] = 'EXCEEDS';
      const free = debitCanonicalPositive(row.free, 4);
      if (free !== null && compareMoney(free, debitFreeLeft(line, draft.own.get(line.id))) === 1) errors[`free.${line.id}`] = encodeFieldIssue({ code: 'TOO_LARGE', params: { max: trimDecimal(debitFreeLeft(line, draft.own.get(line.id))) } });
      lines.push({ sourceLineId: line.id, quantity: qty, ...(free ? { freeQuantity: free } : {}), ...(draft.multiGodown && row.godownId ? { godownId: row.godownId } : {}), ...lotsBody(row.lots) });
      sent.push({ kind: 'return', lineId: line.id });
    }
  } else {
    const used = new Map<string, string>();
    for (const row of draft.adjustments) {
      if (row.lineId === '' && row.amount.trim() === '') continue;
      const line = byId.get(row.lineId);
      if (!line) {
        errors[`adj.${row.key}.line`] = encodeFieldIssue({ code: 'REQUIRED' });
        continue;
      }
      const amount = debitCanonicalPositive(row.amount, 2);
      if (amount === null) {
        errors[`adj.${row.key}.amount`] = encodeFieldIssue({ code: row.amount.trim() === '' ? 'REQUIRED' : 'TOO_SMALL', params: { min: 0.01 } });
        continue;
      }
      // Several rows on one bill line share what is left of it.
      const left = subMoney(debitRemainingOf(line, draft.own.get(line.id)).taxable, used.get(line.id) ?? '0');
      if (compareMoney(amount, left) === 1) errors[`adj.${row.key}.amount`] = 'EXCEEDS';
      used.set(line.id, sumMoney([used.get(line.id) ?? '0', amount]));
      lines.push({ sourceLineId: line.id, amount });
      sent.push({ kind: 'adjustment', key: row.key });
    }
  }
  if (lines.length === 0) errors['lines'] = encodeFieldIssue({ code: 'TOO_FEW', params: { min: 1 } });
  if (Object.keys(errors).length > 0) return { body: null, errors, sent };
  return {
    errors,
    sent,
    body: { date: draft.date, kind: draft.kind, reason: draft.reason.trim() || null, notes: draft.notes.trim() || null, lines },
  };
}

export interface LiveDebit {
  /** Per row (bill line id for returns, row key for adjustments): the line's amounts with the ITC and reverse-charge split. */
  lines: Map<string, PurchaseTaxLineResult>;
  totals: PurchaseTaxTotals;
  regime: 'intra' | 'inter';
}

const ZERO_DEBITED = { quantity: '0', taxable: '0.00', cgst: '0.00', sgst: '0.00', igst: '0.00', cess: '0.00' };

/**
 * Live figures: `computeCreditLine` for each row, then `summarizePurchaseLines` for the ITC reversed, the reverse-charge
 * tax reversed and the amount recoverable from the supplier (display only). The bill does not expose per-tax "debited so
 * far", so for earlier debits it takes the same share of the bill line's tax as their quantity (an estimate that only
 * matters on a final return after other notes; the server's saved figures replace it).
 */
export function computeLiveDebit(
  draft: DebitDraft,
  doc: Pick<PurchaseDocumentDetail, 'placeOfSupply' | 'pricesIncludeTax' | 'taxRegime' | 'stateHalfLabel' | 'roundOffEnabled' | 'supplierSnapshot' | 'recipient'>,
): LiveDebit | null {
  const creditCtx = { supplierStateCode: doc.supplierSnapshot.stateCode, placeOfSupply: doc.placeOfSupply, pricesIncludeTax: doc.pricesIncludeTax };
  const keys: string[] = [];
  const inputs: PurchaseLineSummaryInput[] = [];
  const toBillLine = (l: PurchaseDocumentLineView) => ({
    quantity: l.quantity,
    rate: l.rate,
    taxableAmount: l.taxableAmount,
    cgstAmount: l.cgstAmount,
    sgstAmount: l.sgstAmount,
    igstAmount: l.igstAmount,
    cessAmount: l.cessAmount,
    taxRate: l.taxRate.appliedRate,
    cessRate: l.taxRate.appliedCessRate,
    cgstRate: l.cgstRate,
    sgstRate: l.sgstRate,
    igstRate: l.igstRate,
  });
  const debitedOf = (l: PurchaseDocumentLineView, other: DebitRemaining) => {
    if (l.quantity !== null && isPositiveMoney(other.otherQuantity) && compareMoney(other.otherQuantity, l.quantity) === -1) {
      try {
        const share = computeCreditLine(creditCtx, { kind: 'return', quantity: other.otherQuantity, invoice: toBillLine(l), credited: ZERO_DEBITED });
        return { quantity: other.otherQuantity, taxable: other.otherTaxable, cgst: share.cgstAmount, sgst: share.sgstAmount, igst: share.igstAmount, cess: share.cessAmount };
      } catch {
        /* falls through to the plain figures */
      }
    }
    return { ...ZERO_DEBITED, quantity: other.otherQuantity, taxable: other.otherTaxable };
  };
  const summaryInput = (line: PurchaseDocumentLineView, r: ReturnType<typeof computeCreditLine>, quantity?: string): PurchaseLineSummaryInput => ({
    ...r,
    taxRate: line.taxRate.appliedRate,
    cessRate: line.taxRate.appliedCessRate,
    reverseCharge: line.reverseCharge,
    itcEligibility: line.itcEligibility,
    itemType: line.item.itemType,
    ...(quantity !== undefined ? { quantity } : {}),
  });
  try {
    if (draft.kind === 'return') {
      for (const line of draft.billLines) {
        const qty = debitCanonicalPositive(draft.returns[line.id]?.qty ?? '', 4);
        if (qty === null) continue;
        const rem = debitRemainingOf(line, draft.own.get(line.id));
        if (rem.quantity === null || compareMoney(qty, rem.quantity) === 1) continue;
        const r = computeCreditLine(creditCtx, { kind: 'return', quantity: qty, invoice: toBillLine(line), credited: debitedOf(line, rem) });
        keys.push(line.id);
        inputs.push(summaryInput(line, r, qty));
      }
    } else {
      const byId = new Map(draft.billLines.map((l) => [l.id, l]));
      for (const row of draft.adjustments) {
        const line = byId.get(row.lineId);
        const amount = debitCanonicalPositive(row.amount, 2);
        if (!line || amount === null) continue;
        const rem = debitRemainingOf(line, draft.own.get(line.id));
        if (compareMoney(amount, rem.taxable) === 1) continue;
        const r = computeCreditLine(creditCtx, { kind: 'adjustment', amount, invoice: toBillLine(line), credited: debitedOf(line, rem) });
        keys.push(row.key);
        inputs.push(summaryInput(line, r));
      }
    }
    if (inputs.length === 0) return null;
    const summary = summarizePurchaseLines(inputs, {
      roundOff: doc.roundOffEnabled,
      recipientRegistered: doc.recipient.gstin !== null,
      regime: doc.taxRegime,
      stateHalfLabel: doc.stateHalfLabel,
    });
    return { lines: new Map(keys.map((k, i) => [k, summary.lines[i] as PurchaseTaxLineResult])), totals: summary.totals, regime: summary.regime };
  } catch {
    return null;
  }
}
