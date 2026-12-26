import { PLACE_OF_SUPPLY_CODES, computePurchaseTax } from '@books/shared';
import type {
  ItemResponse,
  LotPick,
  PurchaseDocumentDetail,
  PurchaseItcEligibility,
  PurchaseLineBody,
  PurchaseLineInput,
  PurchaseTaxResult,
  SalesDiscountKind,
  TaxRateResponse,
} from '@books/shared';

import type { BillWriteBody } from '../../../shared/api/purchase.js';
import { encodeFieldIssue } from '../../../shared/i18n/index.js';
import { OWN_UNIT, itemUnitsOf, lineUnitsBody, unitsFromView } from '../../../shared/lib/lineUnits.js';
import type { ItemUnits, LineUnits } from '../../../shared/lib/lineUnits.js';
import { lotsBody, lotsFromView } from '../../../shared/lib/lots.js';
import { completeTypedAmount, normalizeDecimalInput } from '../../../shared/lib/money.js';

/** What a picked item carries into a line: unit, kind, HSN/SAC, GST rate and the purchase rate (null when the caller may not see rates). */
export interface PurchaseItemOption extends ItemUnits {
  id: string;
  name: string;
  code: string | null;
  unit: string;
  itemType: 'goods' | 'service';
  hsnCode: string | null;
  taxRateId: string | null;
  purchaseRate: string | null;
  /** The item's own description, for a new line. */
  description?: string | null | undefined;
}

export function purchaseItemOption(i: ItemResponse): PurchaseItemOption {
  return {
    id: i.id,
    name: i.name,
    code: i.code,
    unit: i.unit,
    itemType: i.itemType,
    hsnCode: i.hsnCode,
    taxRateId: i.taxRateId,
    purchaseRate: i.ratesVisible.cost ? i.purchaseRate : null,
    description: i.description,
    ...itemUnitsOf(i),
  };
}

export interface PurchaseSupplierOption {
  id: string;
  name: string;
  gstin: string | null;
  stateCode: string;
  creditDays: number | null;
}

export interface PurchaseLineState extends LineUnits {
  key: string;
  item: PurchaseItemOption | null;
  description: string;
  hsnCode: string;
  quantity: string;
  rate: string;
  discountKind: SalesDiscountKind;
  discountValue: string;
  taxRateId: string;
  /** Empty = inherit the header godown (multi-godown only). */
  godownId: string;
  /** The batches or serial numbers chosen for this line. */
  lots: LotPick[];
  /** Reverse charge on this line (Q-GST-07 A). */
  reverseCharge: boolean;
  /** Input tax credit treatment (Q-GST-05 A); `eligible` unless the operator or reviewer says otherwise. */
  itc: PurchaseItcEligibility;
  /** Kept through an edit so a converted line stays linked (T-1413 sets it). */
  sourceLineId: string;
  /** Display only: the source document's number, set on a converted line. */
  sourceLabel: string;
  /** Display only: the line number the server gave this line (0 for a new one), to match its warnings. */
  serverLineNo: number;
  /** Display only: what the paper or sentence says for this line, when AI help filled it in (M57). */
  readAs?: string | undefined;
}

let counter = 0;
const nextKey = (): string => `p${Date.now().toString(36)}${(counter += 1)}`;

export const newPurchaseLine = (): PurchaseLineState => ({
  ...OWN_UNIT,
  key: nextKey(),
  item: null,
  description: '',
  hsnCode: '',
  quantity: '',
  rate: '',
  discountKind: 'percent',
  discountValue: '',
  taxRateId: '',
  godownId: '',
  lots: [],
  reverseCharge: false,
  itc: 'eligible',
  sourceLineId: '',
  sourceLabel: '',
  serverLineNo: 0,
});

/** What picking an item puts on a line. A zero rate means none was set on the item, so the rate stays blank to type. */
export function purchaseItemFills(item: PurchaseItemOption): Pick<PurchaseLineState, 'item' | 'lots' | 'hsnCode' | 'taxRateId'> & Partial<PurchaseLineState> {
  return {
    ...OWN_UNIT,
    item,
    lots: [],
    hsnCode: item.hsnCode ?? '',
    taxRateId: item.taxRateId ?? '',
    ...(item.purchaseRate && /[1-9]/.test(item.purchaseRate) ? { rate: trimDecimal(item.purchaseRate, 2) } : {}),
    ...(item.description ? { description: item.description } : {}),
  };
}

/** Drops trailing zeros of the fraction, never below `minDp` digits. String edits only. */
export function trimDecimal(value: string, minDp = 0): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) return value;
  let fraction = (match[3] ?? '').padEnd(minDp, '0');
  while (fraction.length > minDp && fraction.endsWith('0')) fraction = fraction.slice(0, -1);
  return `${match[1] ?? ''}${match[2] ?? '0'}${fraction ? `.${fraction}` : ''}`;
}

export function purchaseLinesFromDetail(doc: PurchaseDocumentDetail): PurchaseLineState[] {
  if (doc.lines.length === 0) return [newPurchaseLine()];
  return doc.lines.map((l) => {
    const units = unitsFromView(l);
    return {
      ...units.line,
      key: nextKey(),
      item: {
        id: l.item.id,
        name: l.item.name,
        code: l.item.code,
        unit: units.ownUnit,
        itemType: l.item.itemType,
        hsnCode: l.hsnCode,
        taxRateId: l.taxRate.id,
        purchaseRate: null,
        ...units.item,
      },
      description: l.description ?? '',
      hsnCode: l.hsnCode ?? '',
      quantity: l.quantity ? trimDecimal(l.quantity) : '',
      rate: l.rate ? trimDecimal(l.rate, 2) : '',
      discountKind: l.discount?.kind ?? 'percent',
      discountValue: l.discount ? trimDecimal(l.discount.value) : '',
      taxRateId: l.taxRate.id,
      godownId: l.godown?.id ?? '',
      lots: lotsFromView(l.lots),
      reverseCharge: l.reverseCharge,
      itc: l.itcEligibility,
      sourceLineId: l.source?.lineId ?? '',
      sourceLabel: l.source?.number ?? '',
      serverLineNo: l.lineNo,
    };
  });
}

/** A line the user has not started: no item and no quantity. Ignored on save, so the trailing empty row never blocks. */
export const isBlankPurchaseLine = (l: PurchaseLineState): boolean => l.item === null && l.quantity.trim() === '' && l.rate.trim() === '' && !l.readAs;

const DECIMAL_4 = /^\d{1,14}(\.\d{1,4})?$/;
const HSN = /^\d{4,8}$/;

function quantityProblem(value: string): string | null {
  const v = value.trim();
  if (v === '') return encodeFieldIssue({ code: 'REQUIRED' });
  if (!DECIMAL_4.test(v)) return encodeFieldIssue({ code: 'RATE_FORMAT_INVALID' });
  if (!/[1-9]/.test(v)) return encodeFieldIssue({ code: 'TOO_SMALL', params: { min: 0.0001 } });
  return null;
}

function rateProblem(value: string): string | null {
  const v = value.trim();
  if (v === '') return encodeFieldIssue({ code: 'REQUIRED' });
  return DECIMAL_4.test(v) ? null : encodeFieldIssue({ code: 'RATE_FORMAT_INVALID' });
}

export interface BillDraft {
  supplierId: string | null;
  date: string;
  supplierBillNumber: string;
  supplierBillDate: string;
  dueDate: string;
  placeOfSupply: string;
  pricesIncludeTax: boolean;
  roundOffEnabled: boolean;
  /** The total printed on the supplier's bill, for the mismatch check; empty = not entered. */
  supplierBillTotal: string;
  /** Null = the default (the server resolves it). Only holders of `accounting.view` can set it. */
  purchaseLedgerId: string | null;
  /** Header godown; empty = the default godown. */
  godownId: string;
  multiGodown: boolean;
  notes: string;
  /** When false (the company has no GSTIN) reverse charge cannot be sent (T-1401 D6). */
  recipientRegistered: boolean;
  /** Submit and post need the supplier's bill number (T-1402 D2); a draft does not. */
  requireBillNumber: boolean;
  lines: PurchaseLineState[];
}

export type FormErrors = Record<string, string>;

/** Client-side checks before a save; the server stays authoritative. Field paths mirror the API's (`lines.0.quantity`). */
export function validateBill(draft: BillDraft): { body: BillWriteBody | null; errors: FormErrors } {
  const errors: FormErrors = {};
  if (!draft.supplierId) errors['supplierId'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (!draft.date) errors['date'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (draft.requireBillNumber && draft.supplierBillNumber.trim() === '') errors['supplierBillNumber'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (draft.supplierBillDate && draft.date && draft.supplierBillDate > draft.date) errors['supplierBillDate'] = encodeFieldIssue({ code: 'DATE_RANGE_INVALID' });
  if (draft.dueDate && draft.date && draft.dueDate < draft.date) errors['dueDate'] = encodeFieldIssue({ code: 'DATE_RANGE_INVALID' });
  if (draft.supplierBillTotal.trim() !== '' && !DECIMAL_4.test(draft.supplierBillTotal.trim())) errors['supplierBillTotal'] = encodeFieldIssue({ code: 'RATE_FORMAT_INVALID' });
  const lines = draft.lines.filter((l) => !isBlankPurchaseLine(l));
  lines.forEach((l, i) => {
    if (!l.item) errors[`lines.${i}.itemId`] = encodeFieldIssue({ code: 'REQUIRED' });
    const q = quantityProblem(l.quantity);
    if (q) errors[`lines.${i}.quantity`] = q;
    if (l.freeQuantity.trim() !== '' && !DECIMAL_4.test(l.freeQuantity.trim())) errors[`lines.${i}.freeQuantity`] = encodeFieldIssue({ code: 'RATE_FORMAT_INVALID' });
    const r = rateProblem(l.rate);
    if (r) errors[`lines.${i}.rate`] = r;
    if (l.discountValue.trim() !== '' && !DECIMAL_4.test(l.discountValue.trim())) errors[`lines.${i}.discount`] = encodeFieldIssue({ code: 'RATE_FORMAT_INVALID' });
    if (l.hsnCode.trim() !== '' && !HSN.test(l.hsnCode.trim())) errors[`lines.${i}.hsnCode`] = encodeFieldIssue({ code: 'FORMAT_INVALID' });
  });
  if (lines.length === 0) errors['lines'] = encodeFieldIssue({ code: 'TOO_FEW', params: { min: 1 } });
  if (Object.keys(errors).length > 0) return { body: null, errors };

  const body: BillWriteBody = {
    date: draft.date,
    supplierId: draft.supplierId as string,
    placeOfSupply: draft.placeOfSupply,
    pricesIncludeTax: draft.pricesIncludeTax,
    roundOffEnabled: draft.roundOffEnabled,
    supplierReference: null,
    supplierBillNumber: draft.supplierBillNumber.trim() || null,
    supplierBillDate: draft.supplierBillDate || null,
    supplierBillTotal: draft.supplierBillTotal.trim() || null,
    notes: draft.notes.trim() || null,
    ...(draft.dueDate ? { dueDate: draft.dueDate } : {}),
    ...(draft.purchaseLedgerId ? { purchaseLedgerId: draft.purchaseLedgerId } : {}),
    ...(draft.multiGodown && draft.godownId ? { godownId: draft.godownId } : {}),
    lines: lines.map((l): PurchaseLineBody => {
      const discount = l.discountValue.trim() === '' ? null : { kind: l.discountKind, value: l.discountValue.trim() };
      return {
        itemId: (l.item as PurchaseItemOption).id,
        description: l.description.trim() || null,
        ...(l.hsnCode.trim() ? { hsnCode: l.hsnCode.trim() } : {}),
        quantity: l.quantity.trim(),
        rate: l.rate.trim(),
        discount,
        ...(l.taxRateId ? { taxRateId: l.taxRateId } : {}),
        ...(draft.multiGodown && l.godownId ? { godownId: l.godownId } : {}),
        ...lineUnitsBody(l),
        ...lotsBody(l.lots),
        reverseCharge: draft.recipientRegistered ? l.reverseCharge : false,
        itcEligibility: l.itc,
        ...(l.sourceLineId ? { sourceLineId: l.sourceLineId } : {}),
      };
    }),
  };
  return { body, errors };
}

/**
 * Server problems keyed for the form. A coded field problem keeps its path (`lines.2.quantity`); a line-level reason
 * (`PURCHASE_TAX_RATE_REQUIRED { lineNo }` and friends) lands on that line's own cell (`lineNo` is 1-based and counts
 * the lines as sent, which the form sends without its blank rows).
 */
export function purchaseServerFormErrors(
  fieldIssues: Record<string, Array<{ code: string; params?: Record<string, string | number> | undefined }>> | undefined,
  reason: string | undefined,
  params: Record<string, string | number> | undefined,
  nonBlankRowIndexes: readonly number[],
): FormErrors {
  const out: FormErrors = {};
  for (const [path, issues] of Object.entries(fieldIssues ?? {})) {
    const first = issues[0];
    if (!first) continue;
    // `lines.N.x` from the server counts the sent lines; map it back to the grid's row.
    const m = /^lines\.(\d+)\.(.+)$/.exec(path);
    const row = m ? nonBlankRowIndexes[Number(m[1])] : undefined;
    out[m && row !== undefined ? `lines.${row}.${m[2]}` : path] = encodeFieldIssue(first);
  }
  const lineNo = typeof params?.['lineNo'] === 'number' ? params['lineNo'] : Number(params?.['lineNo']);
  const row = Number.isInteger(lineNo) && lineNo >= 1 ? nonBlankRowIndexes[lineNo - 1] : undefined;
  if (row !== undefined && reason) {
    const cell = LINE_REASON_CELL[reason];
    if (cell) out[`lines.${row}.${cell}`] = encodeFieldIssue({ code: 'INVALID' });
  }
  const header = HEADER_REASON_FIELD[reason ?? ''];
  if (header) out[header] = encodeFieldIssue({ code: reason === 'PURCHASE_SUPPLIER_BILL_NUMBER_REQUIRED' ? 'REQUIRED' : 'INVALID' });
  return out;
}

/** Which cell of the line each server line reason points at. */
const LINE_REASON_CELL: Record<string, string> = {
  PURCHASE_TAX_RATE_REQUIRED: 'taxRateId',
  PURCHASE_TAX_RATE_INVALID: 'taxRateId',
  PURCHASE_HSN_REQUIRED: 'hsnCode',
  PURCHASE_DISCOUNT_INVALID: 'discount',
  PURCHASE_ITEM_INVALID: 'itemId',
  PURCHASE_GODOWN_INVALID: 'godownId',
  PURCHASE_CONVERSION_EXCEEDS_REMAINING: 'quantity',
};

/** Header problems that have a field of their own. */
const HEADER_REASON_FIELD: Record<string, string> = {
  PURCHASE_SUPPLIER_INVALID: 'supplierId',
  PURCHASE_SUPPLIER_BILL_NUMBER_REQUIRED: 'supplierBillNumber',
  PURCHASE_SUPPLIER_BILL_DATE_INVALID: 'supplierBillDate',
  PURCHASE_PLACE_OF_SUPPLY_INVALID: 'placeOfSupply',
  PURCHASE_LEDGER_INVALID: 'purchaseLedgerId',
};

export const purchaseNonBlankRows = (lines: readonly PurchaseLineState[]): number[] =>
  lines.flatMap((l, i) => (isBlankPurchaseLine(l) ? [] : [i]));

// ------------------------------------------------------------------ live totals

export interface PurchaseLiveInput {
  lines: readonly PurchaseLineState[];
  taxRates: readonly TaxRateResponse[];
  /** The supplier's state and registration; null (no supplier picked yet) means nothing can be computed. */
  supplier: { stateCode: string; registered: boolean } | null;
  placeOfSupply: string;
  pricesIncludeTax: boolean;
  roundOff: boolean;
  /** The company has a GSTIN (T-1401 D6). */
  recipientRegistered: boolean;
}

export interface PurchaseLiveTotals {
  result: PurchaseTaxResult;
  /** Grid row -> index in `result.lines`; rows missing from it are incomplete and not counted. */
  rowIndex: ReadonlyMap<number, number>;
}

const canonical = (raw: string): string | null => {
  const n = normalizeDecimalInput(completeTypedAmount(raw), 4);
  return n === null || n.startsWith('-') ? null : n;
};

/**
 * The live purchase totals (T-1411 D5): the shared `computePurchaseTax` over every complete line, so the browser and the
 * server use one arithmetic. A line missing its item, quantity, rate or GST rate is left out until it is complete.
 * Returns `null` when nothing can be computed (no supplier, an invalid place of supply, or no complete line) or when the
 * compute refuses the input (a discount above the line); the server's figures on save are the ones that count. Money
 * stays decimal strings throughout.
 */
export function computeLivePurchaseTotals(input: PurchaseLiveInput): PurchaseLiveTotals | null {
  if (!input.supplier || !PLACE_OF_SUPPLY_CODES.includes(input.placeOfSupply)) return null;
  const rates = new Map(input.taxRates.map((r) => [r.id, r]));
  const rowIndex = new Map<number, number>();
  const taxLines: PurchaseLineInput[] = [];
  input.lines.forEach((l, row) => {
    if (!l.item) return;
    const quantity = canonical(l.quantity);
    const rate = canonical(l.rate);
    const taxRate = rates.get(l.taxRateId);
    if (quantity === null || rate === null || !taxRate || !/[1-9]/.test(quantity)) return;
    let discount: PurchaseLineInput['discount'] = null;
    if (l.discountValue.trim() !== '') {
      const value = canonical(l.discountValue);
      if (value === null) return;
      discount = { kind: l.discountKind, value };
    }
    rowIndex.set(row, taxLines.length);
    taxLines.push({
      kind: 'quantity',
      quantity,
      rate,
      discount,
      taxRate: taxRate.rate,
      cessRate: taxRate.cessRate,
      reverseCharge: input.recipientRegistered && l.reverseCharge,
      itcEligibility: l.itc,
      itemType: l.item.itemType,
    });
  });
  if (taxLines.length === 0) return null;
  try {
    const result = computePurchaseTax(
      {
        supplierStateCode: input.supplier.stateCode,
        placeOfSupply: input.placeOfSupply,
        pricesIncludeTax: input.pricesIncludeTax,
        roundOff: input.roundOff,
        supplierRegistered: input.supplier.registered,
        recipientRegistered: input.recipientRegistered,
      },
      taxLines,
    );
    return { result, rowIndex };
  } catch {
    return null;
  }
}
