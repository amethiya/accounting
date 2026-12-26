import { computeCreditLine, computeCreditTotals } from '@books/shared';
import type {
  CreditNoteBody,
  CreditNoteKind,
  LotPick,
  SalesDocumentDetail,
  SalesDocumentLineView,
  SalesTaxLineResult,
  SalesTaxTotals,
} from '@books/shared';

import type { FormErrors } from './form.js';
import { trimDecimal } from './form.js';
import { encodeFieldIssue } from '../../../shared/i18n/index.js';
import { lotsBody, lotsFromView } from '../../../shared/lib/lots.js';
import { compareMoney, completeTypedAmount, isPositiveMoney, normalizeDecimalInput, subMoney, sumMoney } from '../../../shared/lib/money.js';

/**
 * Credit-note form logic (T-1313 D2). Pure functions over decimal STRINGS (the shared `computeCreditLine` for the live
 * figures, `sumMoney`/`subMoney`/`compareMoney` for the rest); the server recomputes every amount and wins.
 */

/** What this credit note already holds against one invoice line. */
export interface OwnTake {
  quantity: string;
  taxable: string;
  free: string;
}

/** The credit note's own saved lines, summed per invoice line (several of its lines may point at one invoice line). */
export function ownTakeBySource(doc: SalesDocumentDetail | undefined): Map<string, OwnTake> {
  const out = new Map<string, OwnTake>();
  for (const l of doc?.lines ?? []) {
    const id = l.source?.lineId;
    if (!id) continue;
    const prev = out.get(id) ?? { quantity: '0.0000', taxable: '0.00', free: '0.0000' };
    out.set(id, { quantity: sumMoney([prev.quantity, l.quantity ?? '0']), taxable: sumMoney([prev.taxable, l.taxableAmount]), free: sumMoney([prev.free, l.freeQuantity ?? '0']) });
  }
  return out;
}

export interface Remaining {
  /** Null for a value line of the invoice (no quantity). */
  quantity: string | null;
  taxable: string;
  /** What other live credit notes already took (not this one), for the estimate of "credited so far". */
  otherQuantity: string;
  otherTaxable: string;
}

/**
 * What is still creditable on an invoice line: the invoice's quantity and taxable value, less what every OTHER live
 * credit note took. The invoice's `creditedQuantity` / `creditedTaxable` count live drafts too, this one included, so
 * its own saved take is added back.
 */
export function remainingOf(line: SalesDocumentLineView, own: OwnTake | undefined): Remaining {
  const otherQuantity = subMoney(line.creditedQuantity ?? '0', own?.quantity ?? '0');
  const otherTaxable = subMoney(line.creditedTaxable ?? '0', own?.taxable ?? '0');
  const floor = (v: string): string => (v.startsWith('-') ? '0.00' : v);
  return {
    quantity: line.quantity === null ? null : floor(subMoney(line.quantity, otherQuantity)),
    taxable: floor(subMoney(line.taxableAmount, otherTaxable)),
    otherQuantity,
    otherTaxable,
  };
}

/** Free goods of the line that can still come back; "0" when it had none. */
export function freeLeft(line: SalesDocumentLineView, own: OwnTake | undefined): string {
  const left = subMoney(line.freeQuantity ?? '0', subMoney(line.returnedFree ?? '0', own?.free ?? '0'));
  return left.startsWith('-') ? '0' : left;
}

/** Return quantities: one entry per invoice line, as typed. Zero or empty means the line is not returned. */
export interface ReturnRow {
  qty: string;
  /** Free goods that come back with it. */
  free: string;
  godownId: string;
  lots: LotPick[];
}

export interface AdjustmentRow {
  key: string;
  lineId: string;
  amount: string;
}

let counter = 0;
export const newAdjustmentRow = (lineId = ''): AdjustmentRow => ({ key: `a${Date.now().toString(36)}${(counter += 1)}`, lineId, amount: '' });

export function returnRowsFrom(doc: SalesDocumentDetail): Record<string, ReturnRow> {
  const rows: Record<string, ReturnRow> = {};
  for (const l of doc.lines) {
    const id = l.source?.lineId;
    if (!id || l.lineKind !== 'quantity' || rows[id]) continue;
    rows[id] = { qty: l.quantity ? trimDecimal(l.quantity) : '', free: isPositiveMoney(l.freeQuantity ?? '0') ? trimDecimal(l.freeQuantity ?? '') : '', godownId: l.godown?.id ?? '', lots: lotsFromView(l.lots) };
  }
  return rows;
}

export function adjustmentRowsFrom(doc: SalesDocumentDetail): AdjustmentRow[] {
  return doc.lines.filter((l) => l.lineKind === 'value' && l.source).map((l) => ({ ...newAdjustmentRow(l.source?.lineId ?? ''), amount: trimDecimal(l.taxableAmount, 2) }));
}

/** A typed quantity or amount as a canonical positive decimal, or null when it is empty, zero or not a number. */
export function canonicalPositive(raw: string, maxDp: number): string | null {
  const n = normalizeDecimalInput(completeTypedAmount(raw), maxDp);
  return n === null || n.startsWith('-') || !/[1-9]/.test(n) ? null : n;
}

/**
 * Clamps a typed value to what is left: the field never holds more than Remaining. Returns the text to keep and whether
 * it was cut. A value that does not parse yet (half-typed) is left alone.
 */
export function clampToRemaining(raw: string, remaining: string, maxDp: number): { value: string; clamped: boolean } {
  const n = normalizeDecimalInput(completeTypedAmount(raw), maxDp);
  if (n === null || n.startsWith('-')) return { value: raw, clamped: false };
  if (compareMoney(n, remaining) === 1) return { value: trimDecimal(remaining, maxDp === 2 ? 2 : 0), clamped: true };
  return { value: raw, clamped: false };
}

export interface CreditDraft {
  kind: CreditNoteKind;
  date: string;
  reason: string;
  notes: string;
  invoiceLines: readonly SalesDocumentLineView[];
  own: ReadonlyMap<string, OwnTake>;
  returns: Readonly<Record<string, ReturnRow>>;
  adjustments: readonly AdjustmentRow[];
  multiGodown: boolean;
}

/** What each sent line was, in order, so a server `lineNo` can be mapped back to its row. */
export type SentLine = { kind: 'return'; lineId: string } | { kind: 'adjustment'; key: string };

/** Client checks before a save; the server stays authoritative. Error keys: `return.<invoiceLineId>`, `adj.<rowKey>.amount`, `adj.<rowKey>.line`. */
export function validateCreditNote(draft: CreditDraft, forSubmit: boolean): { body: CreditNoteBody | null; errors: FormErrors; sent: SentLine[] } {
  const errors: FormErrors = {};
  const sent: SentLine[] = [];
  const lines: CreditNoteBody['lines'] = [];
  const byId = new Map(draft.invoiceLines.map((l) => [l.id, l]));
  if (!draft.date) errors['date'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (forSubmit && draft.reason.trim() === '') errors['reason'] = encodeFieldIssue({ code: 'REQUIRED' });

  if (draft.kind === 'return') {
    for (const line of draft.invoiceLines) {
      const row = draft.returns[line.id];
      if (!row || row.qty.trim() === '') continue;
      const qty = canonicalPositive(row.qty, 4);
      if (qty === null) {
        if (normalizeDecimalInput(completeTypedAmount(row.qty), 4) === null) errors[`return.${line.id}`] = encodeFieldIssue({ code: 'RATE_FORMAT_INVALID' });
        continue; // zero removes the row
      }
      const remaining = remainingOf(line, draft.own.get(line.id)).quantity ?? '0';
      if (compareMoney(qty, remaining) === 1) errors[`return.${line.id}`] = encodeFieldIssue({ code: 'TOO_LARGE', params: { max: trimDecimal(remaining) } });
      const free = canonicalPositive(row.free, 4);
      if (free !== null && compareMoney(free, freeLeft(line, draft.own.get(line.id))) === 1) errors[`free.${line.id}`] = encodeFieldIssue({ code: 'TOO_LARGE', params: { max: trimDecimal(freeLeft(line, draft.own.get(line.id))) } });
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
      const amount = canonicalPositive(row.amount, 2);
      if (amount === null) {
        errors[`adj.${row.key}.amount`] = encodeFieldIssue({ code: row.amount.trim() === '' ? 'REQUIRED' : 'TOO_SMALL', params: { min: 0.01 } });
        continue;
      }
      // Several rows on one invoice line share what is left of it.
      const left = subMoney(remainingOf(line, draft.own.get(line.id)).taxable, used.get(line.id) ?? '0');
      if (compareMoney(amount, left) === 1) errors[`adj.${row.key}.amount`] = encodeFieldIssue({ code: 'TOO_LARGE', params: { max: left } });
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

export interface LiveCredit {
  lines: Map<string, SalesTaxLineResult>;
  totals: SalesTaxTotals;
  regime: 'intra' | 'inter';
}

const ZERO_CREDITED = { quantity: '0', taxable: '0.00', cgst: '0.00', sgst: '0.00', igst: '0.00', cess: '0.00' };

/**
 * Live figures: the shared `computeCreditLine` for each row (display only). The invoice does not expose per-tax
 * "credited so far", so for earlier credits it uses the same share of the invoice line's tax as their quantity (an
 * estimate that only matters on a final return after other notes; the server's saved figures replace it).
 * Returns the per-row results (by invoice line id for returns, row key for adjustments) and the totals.
 */
export function computeLiveCredit(
  draft: CreditDraft,
  ctx: { supplierStateCode: string; placeOfSupply: string; pricesIncludeTax: boolean; roundOff: boolean; regime: 'intra' | 'inter' },
): LiveCredit | null {
  const results = new Map<string, SalesTaxLineResult>();
  const ordered: SalesTaxLineResult[] = [];
  const creditCtx = { supplierStateCode: ctx.supplierStateCode, placeOfSupply: ctx.placeOfSupply, pricesIncludeTax: ctx.pricesIncludeTax };
  const toInvoiceLine = (l: SalesDocumentLineView) => ({
    quantity: l.quantity,
    rate: l.rate,
    taxableAmount: l.taxableAmount,
    cgstAmount: l.cgstAmount,
    sgstAmount: l.sgstAmount,
    igstAmount: l.igstAmount,
    cessAmount: l.cessAmount,
    taxRate: l.taxRate.rate,
    cessRate: l.taxRate.cessRate,
    cgstRate: l.cgstRate,
    sgstRate: l.sgstRate,
    igstRate: l.igstRate,
  });
  const creditedOf = (l: SalesDocumentLineView, other: Remaining) => {
    if (l.quantity !== null && isPositiveMoney(other.otherQuantity) && compareMoney(other.otherQuantity, l.quantity) === -1) {
      try {
        const share = computeCreditLine(creditCtx, { kind: 'return', quantity: other.otherQuantity, invoice: toInvoiceLine(l), credited: ZERO_CREDITED });
        return { quantity: other.otherQuantity, taxable: other.otherTaxable, cgst: share.cgstAmount, sgst: share.sgstAmount, igst: share.igstAmount, cess: share.cessAmount };
      } catch {
        /* falls through to the plain figures */
      }
    }
    return { ...ZERO_CREDITED, quantity: other.otherQuantity, taxable: other.otherTaxable };
  };
  try {
    if (draft.kind === 'return') {
      for (const line of draft.invoiceLines) {
        const qty = canonicalPositive(draft.returns[line.id]?.qty ?? '', 4);
        if (qty === null) continue;
        const rem = remainingOf(line, draft.own.get(line.id));
        if (rem.quantity === null || compareMoney(qty, rem.quantity) === 1) continue;
        const r = computeCreditLine(creditCtx, { kind: 'return', quantity: qty, invoice: toInvoiceLine(line), credited: creditedOf(line, rem) });
        results.set(line.id, r);
        ordered.push(r);
      }
    } else {
      const byId = new Map(draft.invoiceLines.map((l) => [l.id, l]));
      for (const row of draft.adjustments) {
        const line = byId.get(row.lineId);
        const amount = canonicalPositive(row.amount, 2);
        if (!line || amount === null) continue;
        const rem = remainingOf(line, draft.own.get(line.id));
        if (compareMoney(amount, rem.taxable) === 1) continue;
        const r = computeCreditLine(creditCtx, { kind: 'adjustment', amount, invoice: toInvoiceLine(line), credited: creditedOf(line, rem) });
        results.set(row.key, r);
        ordered.push(r);
      }
    }
  } catch {
    return null;
  }
  if (ordered.length === 0) return null;
  return { lines: results, totals: computeCreditTotals(ordered, ctx.roundOff), regime: ctx.regime };
}
