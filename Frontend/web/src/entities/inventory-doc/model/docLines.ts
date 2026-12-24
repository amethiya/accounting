import type { AdjustmentBody, AdjustmentDetail, LotPick, StockAdjustmentReason, StockDirection, TransferBody, TransferDetail } from '@books/shared';

import { encodeFieldIssue } from '../../../shared/i18n/index.js';
import { lotsBody, lotsFromView } from '../../../shared/lib/lots.js';
import { sumMoney } from '../../../shared/lib/money.js';
import { formatQuantity } from '../../../shared/lib/quantity.js';

/** What a picked item carries: the unit and code travel with the id so a grid never needs a second lookup. */
export interface StockItemRef {
  id: string;
  name: string;
  code: string | null;
  unit: string;
}

export interface TransferLineState {
  key: string;
  item: StockItemRef | null;
  quantity: string;
  lots: LotPick[];
  narration: string;
}

export interface AdjustmentLineState {
  key: string;
  item: StockItemRef | null;
  /** Empty while multi-godown is off (the server uses the default godown). */
  godownId: string;
  direction: StockDirection;
  quantity: string;
  lots: LotPick[];
  /** `in` lines only, and only where values are visible. Empty = "current cost". */
  unitCost: string;
  reason: StockAdjustmentReason;
  narration: string;
}

let counter = 0;
const nextKey = (): string => `l${Date.now().toString(36)}${(counter += 1)}`;

export const newTransferLine = (): TransferLineState => ({ key: nextKey(), item: null, quantity: '', lots: [], narration: '' });

export const newAdjustmentLine = (godownId = '', direction: StockDirection = 'out', reason: StockAdjustmentReason = 'shortage'): AdjustmentLineState => ({
  key: nextKey(),
  item: null,
  godownId,
  direction,
  quantity: '',
  lots: [],
  unitCost: '',
  reason,
  narration: '',
});

export function transferLinesFromDetail(doc: TransferDetail): TransferLineState[] {
  return doc.lines.map((l) => ({ key: nextKey(), item: l.item, quantity: l.quantity, lots: lotsFromView(l.lots), narration: l.narration ?? '' }));
}

export function adjustmentLinesFromDetail(doc: AdjustmentDetail): AdjustmentLineState[] {
  return doc.lines.map((l) => ({
    key: nextKey(),
    item: l.item,
    godownId: l.godown.id,
    direction: l.direction,
    quantity: l.quantity,
    lots: lotsFromView(l.lots),
    unitCost: l.unitCost ?? '',
    reason: l.reason,
    narration: l.narration ?? '',
  }));
}

/** A quantity string the API accepts: positive, up to 4 decimals (the shared `quantityString` shape). */
export function quantityProblem(value: string): string | null {
  const v = value.trim();
  if (v === '') return encodeFieldIssue({ code: 'REQUIRED' });
  if (!/^\d{1,14}(\.\d{1,4})?$/.test(v)) return encodeFieldIssue({ code: 'RATE_FORMAT_INVALID' });
  if (!/[1-9]/.test(v)) return encodeFieldIssue({ code: 'TOO_SMALL', params: { min: 0.0001 } });
  return null;
}

const unitCostProblem = (value: string): string | null =>
  value.trim() === '' || /^\d{1,14}(\.\d{1,4})?$/.test(value.trim()) ? null : encodeFieldIssue({ code: 'RATE_FORMAT_INVALID' });

/** Blank rows (no item, no quantity) are ignored on save, so the trailing empty row never blocks. */
const isBlankTransfer = (l: TransferLineState): boolean => l.item === null && l.quantity.trim() === '';
const isBlankAdjustment = (l: AdjustmentLineState): boolean => l.item === null && l.quantity.trim() === '';

export interface TransferDraft {
  date: string;
  fromGodownId: string;
  toGodownId: string;
  narration: string;
  lines: TransferLineState[];
}

export interface AdjustmentDraft {
  date: string;
  narration: string;
  lines: AdjustmentLineState[];
  /** Whether the unit-cost cell exists at all (values visible). */
  withCost: boolean;
  multiGodown: boolean;
}

export type LineErrors = Record<string, string>;

/** Client-side checks before a save; the server stays authoritative. Field paths mirror the API's (`lines.0.quantity`). */
export function validateTransfer(draft: TransferDraft): { body: TransferBody | null; errors: LineErrors } {
  const errors: LineErrors = {};
  if (!draft.date) errors['date'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (!draft.fromGodownId) errors['fromGodownId'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (!draft.toGodownId) errors['toGodownId'] = encodeFieldIssue({ code: 'REQUIRED' });
  const lines = draft.lines.filter((l) => !isBlankTransfer(l));
  lines.forEach((l, i) => {
    if (!l.item) errors[`lines.${i}.itemId`] = encodeFieldIssue({ code: 'REQUIRED' });
    const q = quantityProblem(l.quantity);
    if (q) errors[`lines.${i}.quantity`] = q;
  });
  if (lines.length === 0) errors['lines'] = encodeFieldIssue({ code: 'TOO_FEW', params: { min: 1 } });
  if (Object.keys(errors).length > 0) return { body: null, errors };
  return {
    errors,
    body: {
      date: draft.date,
      fromGodownId: draft.fromGodownId,
      toGodownId: draft.toGodownId,
      narration: draft.narration.trim() || null,
      lines: lines.map((l) => ({ itemId: (l.item as StockItemRef).id, quantity: l.quantity.trim(), ...lotsBody(l.lots), narration: l.narration.trim() || null })),
    },
  };
}

export function validateAdjustment(draft: AdjustmentDraft): { body: AdjustmentBody | null; errors: LineErrors } {
  const errors: LineErrors = {};
  if (!draft.date) errors['date'] = encodeFieldIssue({ code: 'REQUIRED' });
  const lines = draft.lines.filter((l) => !isBlankAdjustment(l));
  lines.forEach((l, i) => {
    if (!l.item) errors[`lines.${i}.itemId`] = encodeFieldIssue({ code: 'REQUIRED' });
    if (draft.multiGodown && !l.godownId) errors[`lines.${i}.godownId`] = encodeFieldIssue({ code: 'REQUIRED' });
    const q = quantityProblem(l.quantity);
    if (q) errors[`lines.${i}.quantity`] = q;
    if (draft.withCost && l.direction === 'in') {
      const c = unitCostProblem(l.unitCost);
      if (c) errors[`lines.${i}.unitCost`] = c;
    }
  });
  if (lines.length === 0) errors['lines'] = encodeFieldIssue({ code: 'TOO_FEW', params: { min: 1 } });
  if (Object.keys(errors).length > 0) return { body: null, errors };
  return {
    errors,
    body: {
      date: draft.date,
      narration: draft.narration.trim() || null,
      lines: lines.map((l) => ({
        itemId: (l.item as StockItemRef).id,
        ...(draft.multiGodown && l.godownId ? { godownId: l.godownId } : {}),
        direction: l.direction,
        quantity: l.quantity.trim(),
        ...lotsBody(l.lots),
        // A cost travels only from a caller who can see values, only on `in` lines, and only when typed (blank = current cost).
        ...(draft.withCost && l.direction === 'in' && l.unitCost.trim() !== '' ? { unitCost: l.unitCost.trim() } : {}),
        reason: l.reason,
        narration: l.narration.trim() || null,
      })),
    },
  };
}

/** Quantities per unit across lines (decimal strings added exactly, never through `Number`): the post confirmation's totals. */
export function totalsByUnit(lines: ReadonlyArray<{ unit: string; quantity: string }>): Array<{ unit: string; quantity: string }> {
  const groups = new Map<string, string[]>();
  for (const l of lines) groups.set(l.unit, [...(groups.get(l.unit) ?? []), l.quantity]);
  return [...groups.entries()].map(([unit, qs]) => ({ unit, quantity: formatQuantity(sumMoney(qs)) }));
}

/** Server field problems (`lines.0.quantity` ...) keyed for the grid. The API's paths may name `lines.N.<field>`; the rest are kept as given. */
export function serverLineErrors(fieldIssues: Record<string, Array<{ code: string; params?: Record<string, string | number> | undefined }>> | undefined): LineErrors {
  const out: LineErrors = {};
  for (const [path, issues] of Object.entries(fieldIssues ?? {})) {
    const first = issues[0];
    if (first) out[path] = encodeFieldIssue(first);
  }
  return out;
}
