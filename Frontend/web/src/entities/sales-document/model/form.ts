import { PLACE_OF_SUPPLY_CODES, agentCommissionPercent, computeSalesTax } from '@books/shared';
import type {
  ItemResponse,
  LotPick,
  SalesDiscountKind,
  SalesInvoiceTemplate,
  SalesDocumentDetail,
  SalesLineInput,
  SalesTaxResult,
  TaxLineInput,
  TaxRateResponse,
} from '@books/shared';

import type { SalesDocumentWriteBody } from '../../../shared/api/sales.js';
import { encodeFieldIssue } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { OWN_UNIT, itemUnitsOf, lineUnitsBody, unitsFromView } from '../../../shared/lib/lineUnits.js';
import type { ItemUnits, LineUnits } from '../../../shared/lib/lineUnits.js';
import { lotsBody, lotsFromView } from '../../../shared/lib/lots.js';
import { completeTypedAmount, normalizeDecimalInput } from '../../../shared/lib/money.js';

/** What a picked item carries into a line: unit, kind, HSN/SAC, GST rate and the sale rate (null when the caller may not see rates). */
export interface SalesItemOption extends ItemUnits {
  id: string;
  name: string;
  code: string | null;
  unit: string;
  itemType: 'goods' | 'service';
  hsnCode: string | null;
  taxRateId: string | null;
  saleRate: string | null;
  /** The item's own description, for a new line. */
  description?: string | null | undefined;
}

export function salesItemOption(i: ItemResponse): SalesItemOption {
  return {
    id: i.id,
    name: i.name,
    code: i.code,
    unit: i.unit,
    itemType: i.itemType,
    hsnCode: i.hsnCode,
    taxRateId: i.taxRateId,
    saleRate: i.ratesVisible.sale ? i.saleRate : null,
    description: i.description,
    ...itemUnitsOf(i),
  };
}

export interface SalesCustomerOption {
  id: string;
  name: string;
  gstin: string | null;
  stateCode: string;
  creditDays: number | null;
}

/** The agent who brought the sale and the commission agreed for it, as typed. */
export interface SalesAgentOption {
  id: string;
  name: string;
  commissionPercent: string;
}

export interface SalesLineState extends LineUnits {
  key: string;
  item: SalesItemOption | null;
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
  /** Kept through an edit so a converted line stays linked (T-1312 sets it). */
  sourceLineId: string;
  /** Display only: the source document's number ("from QT/.../00003"), set on a converted line. */
  sourceLabel: string;
  /** Display only: the line number the server gave this line (0 for a new one), to match its warnings. */
  serverLineNo: number;
  /** Display only: what the paper or sentence says for this line, when AI help filled it in (M57). */
  readAs?: string | undefined;
}

let counter = 0;
const nextKey = (): string => `s${Date.now().toString(36)}${(counter += 1)}`;

export const newSalesLine = (): SalesLineState => ({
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
  sourceLineId: '',
  sourceLabel: '',
  serverLineNo: 0,
});

/** What picking an item puts on a line. A zero rate means none was set on the item, so the rate stays blank to type. */
export function salesItemFills(item: SalesItemOption): Pick<SalesLineState, 'item' | 'lots' | 'hsnCode' | 'taxRateId'> & Partial<SalesLineState> {
  return {
    ...OWN_UNIT,
    item,
    lots: [],
    hsnCode: item.hsnCode ?? '',
    taxRateId: item.taxRateId ?? '',
    ...(item.saleRate && /[1-9]/.test(item.saleRate) ? { rate: trimDecimal(item.saleRate, 2) } : {}),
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

export function linesFromDetail(doc: SalesDocumentDetail): SalesLineState[] {
  if (doc.lines.length === 0) return [newSalesLine()];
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
        saleRate: null,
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
      sourceLineId: l.source?.lineId ?? '',
      sourceLabel: l.source?.number ?? '',
      serverLineNo: l.lineNo,
    };
  });
}

/** A line the user has not started: no item and no quantity. Ignored on save, so the trailing empty row never blocks. */
export const isBlankSalesLine = (l: SalesLineState): boolean => l.item === null && l.quantity.trim() === '' && l.rate.trim() === '' && !l.readAs;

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

export interface InvoiceDraft {
  /** Which document the form builds; invoices carry a due date and sales ledger, a quotation and a proforma carry `validUntil`. Defaults to an invoice. */
  type?: 'sales_invoice' | 'quotation' | 'proforma_invoice' | 'sales_order' | 'delivery_challan' | undefined;
  validUntil?: string | undefined;
  customerId: string | null;
  date: string;
  dueDate: string;
  placeOfSupply: string;
  pricesIncludeTax: boolean;
  shipName: string;
  shipAddress: string;
  shipState: string;
  customerReference: string;
  customerReferenceDate: string;
  notes: string;
  terms: string;
  /** Null = the default (the server resolves it). Only holders of `accounting.view` can set it. */
  salesLedgerId: string | null;
  /** Header godown; empty = the default godown. */
  godownId: string;
  multiGodown: boolean;
  /** Left out when the company does not use agents. */
  agent?: SalesAgentOption | null | undefined;
  /** T-6707: the kind of sale TCS is charged for; empty = none. Invoices only. */
  tcsSectionCode?: string | undefined;
  lines: SalesLineState[];
}

export type FormErrors = Record<string, string>;

/** Client-side checks before a save; the server stays authoritative. Field paths mirror the API's (`lines.0.quantity`). */
export function validateInvoice(draft: InvoiceDraft): { body: SalesDocumentWriteBody | null; errors: FormErrors } {
  const errors: FormErrors = {};
  if (!draft.customerId) errors['customerId'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (!draft.date) errors['date'] = encodeFieldIssue({ code: 'REQUIRED' });
  const invoice = (draft.type ?? 'sales_invoice') === 'sales_invoice';
  if (draft.validUntil && draft.date && draft.validUntil < draft.date) errors['validUntil'] = encodeFieldIssue({ code: 'DATE_RANGE_INVALID' });
  if (invoice && draft.dueDate && draft.date && draft.dueDate < draft.date) errors['dueDate'] = encodeFieldIssue({ code: 'DATE_RANGE_INVALID' });
  if (draft.agent && !agentCommissionPercent.safeParse(draft.agent.commissionPercent.trim() || '0').success) {
    errors['agentCommissionPercent'] = encodeFieldIssue({ code: 'RATE_FORMAT_INVALID' });
  }
  const lines = draft.lines.filter((l) => !isBlankSalesLine(l));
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

  const shipTo = {
    name: draft.shipName.trim() || null,
    address: draft.shipAddress.trim() || null,
    stateCode: draft.shipState || null,
  };
  const body: SalesDocumentWriteBody = {
    date: draft.date,
    customerId: draft.customerId as string,
    placeOfSupply: draft.placeOfSupply,
    pricesIncludeTax: draft.pricesIncludeTax,
    customerReference: draft.customerReference.trim() || null,
    customerReferenceDate: draft.customerReferenceDate || null,
    notes: draft.notes.trim() || null,
    terms: draft.terms.trim() || null,
    ...(shipTo.name || shipTo.address || shipTo.stateCode ? { shipTo } : { shipTo: null }),
    ...(invoice && draft.dueDate ? { dueDate: draft.dueDate } : {}),
    ...(invoice && draft.tcsSectionCode ? { tcsSectionCode: draft.tcsSectionCode } : {}),
    ...(invoice && draft.salesLedgerId ? { salesLedgerId: draft.salesLedgerId } : {}),
    ...(draft.type === 'quotation' || draft.type === 'proforma_invoice' ? { validUntil: draft.validUntil || null } : {}),
    ...(draft.agent === undefined ? {} : { agentId: draft.agent?.id ?? null, agentCommissionPercent: draft.agent ? draft.agent.commissionPercent.trim() || '0' : null }),
    ...(draft.multiGodown && draft.godownId ? { godownId: draft.godownId } : {}),
    lines: lines.map((l): SalesLineInput => {
      const discount = l.discountValue.trim() === '' ? null : { kind: l.discountKind, value: l.discountValue.trim() };
      return {
        itemId: (l.item as SalesItemOption).id,
        description: l.description.trim() || null,
        ...(l.hsnCode.trim() ? { hsnCode: l.hsnCode.trim() } : {}),
        quantity: l.quantity.trim(),
        rate: l.rate.trim(),
        discount,
        ...(l.taxRateId ? { taxRateId: l.taxRateId } : {}),
        ...(draft.multiGodown && l.godownId ? { godownId: l.godownId } : {}),
        ...lineUnitsBody(l),
        ...lotsBody(l.lots),
        ...(l.sourceLineId ? { sourceLineId: l.sourceLineId } : {}),
      };
    }),
  };
  return { body, errors };
}

/**
 * Server problems keyed for the form. A coded field problem keeps its path (`lines.2.quantity`); a line-level reason
 * (`SALES_TAX_RATE_REQUIRED { lineNo }` and friends) lands on that line's own cell (`lineNo` is 1-based and counts
 * the lines as sent, which the form sends without its blank rows).
 */
export function serverFormErrors(
  fieldIssues: Record<string, Array<{ code: string; params?: Record<string, string | number> | undefined }>> | undefined,
  reason: string | undefined,
  params: Record<string, string | number> | undefined,
  nonBlankRows: readonly number[],
): FormErrors {
  const out: FormErrors = {};
  for (const [path, issues] of Object.entries(fieldIssues ?? {})) {
    const first = issues[0];
    if (!first) continue;
    // `lines.N.x` from the server counts the sent lines; map it back to the grid's row.
    const m = /^lines\.(\d+)\.(.+)$/.exec(path);
    const row = m ? nonBlankRows[Number(m[1])] : undefined;
    out[m && row !== undefined ? `lines.${row}.${m[2]}` : path] = encodeFieldIssue(first);
  }
  const lineNo = typeof params?.['lineNo'] === 'number' ? params['lineNo'] : Number(params?.['lineNo']);
  const row = Number.isInteger(lineNo) && lineNo >= 1 ? nonBlankRows[lineNo - 1] : undefined;
  if (row !== undefined && reason) {
    const cell = LINE_REASON_CELL[reason];
    if (cell) out[`lines.${row}.${cell}`] = encodeFieldIssue({ code: 'INVALID' });
  }
  return out;
}

/** Which cell of the line each server line reason points at. */
const LINE_REASON_CELL: Record<string, string> = {
  SALES_TAX_RATE_REQUIRED: 'taxRateId',
  SALES_TAX_RATE_INVALID: 'taxRateId',
  SALES_HSN_REQUIRED: 'hsnCode',
  SALES_DISCOUNT_INVALID: 'discount',
  SALES_ITEM_INVALID: 'itemId',
  SALES_GODOWN_INVALID: 'godownId',
  SALES_CONVERSION_EXCEEDS_REMAINING: 'quantity',
};

export const nonBlankRows = (lines: readonly SalesLineState[]): number[] =>
  lines.flatMap((l, i) => (isBlankSalesLine(l) ? [] : [i]));

// ------------------------------------------------------------------ live totals

export interface LiveTotalsInput {
  lines: readonly SalesLineState[];
  taxRates: readonly TaxRateResponse[];
  /** The company's state; null (not set yet) means nothing can be computed. */
  supplierStateCode: string | null;
  placeOfSupply: string;
  pricesIncludeTax: boolean;
  roundOff: boolean;
}

export interface LiveTotals {
  result: SalesTaxResult;
  /** Grid row -> index in `result.lines`; rows missing from it are incomplete and not counted. */
  rowIndex: ReadonlyMap<number, number>;
}

const canonical = (raw: string): string | null => {
  const n = normalizeDecimalInput(completeTypedAmount(raw), 4);
  return n === null || n.startsWith('-') ? null : n;
};

/**
 * The live GST totals (T-1311 D5): the shared `computeSalesTax` over every complete line. A line missing its item,
 * quantity, rate or GST rate is left out until it is complete. Returns `null` when nothing can be computed (no company
 * state, an invalid place of supply, or no complete line) or when the compute refuses the input (a discount above the
 * line); the server's figures on save are the ones that count. Money stays decimal strings throughout.
 */
export function computeLiveTotals(input: LiveTotalsInput): LiveTotals | null {
  if (!input.supplierStateCode || !PLACE_OF_SUPPLY_CODES.includes(input.placeOfSupply)) return null;
  const rates = new Map(input.taxRates.map((r) => [r.id, r]));
  const rowIndex = new Map<number, number>();
  const taxLines: TaxLineInput[] = [];
  input.lines.forEach((l, row) => {
    if (!l.item) return;
    const quantity = canonical(l.quantity);
    const rate = canonical(l.rate);
    const taxRate = rates.get(l.taxRateId);
    if (quantity === null || rate === null || !taxRate || !/[1-9]/.test(quantity)) return;
    let discount: TaxLineInput['discount'] = null;
    if (l.discountValue.trim() !== '') {
      const value = canonical(l.discountValue);
      if (value === null) return;
      discount = { kind: l.discountKind, value };
    }
    rowIndex.set(row, taxLines.length);
    taxLines.push({ kind: 'quantity', quantity, rate, discount, taxRate: taxRate.rate, cessRate: taxRate.cessRate });
  });
  if (taxLines.length === 0) return null;
  try {
    const result = computeSalesTax(
      { supplierStateCode: input.supplierStateCode, placeOfSupply: input.placeOfSupply, pricesIncludeTax: input.pricesIncludeTax, roundOff: input.roundOff },
      taxLines,
    );
    return { result, rowIndex };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ recurring template (T-1313 D5)

/** What the entry form starts from when it edits a recurring template instead of a saved document. */
export interface SalesTemplateSeed {
  customer: SalesCustomerOption | null;
  placeOfSupply: string;
  pricesIncludeTax: boolean;
  shipName: string;
  shipAddress: string;
  shipState: string;
  customerReference: string;
  notes: string;
  terms: string;
  salesLedger: { id: string; name: string } | null;
  godownId: string;
  /** "Due in N days"; empty = the customer's or the company's terms. */
  dueDays: string;
  lines: SalesLineState[];
}

/** How the host of a `template`-mode entry form reads the template and shows server problems on it. */
export interface SalesTemplateHandle {
  /** Validates the form (showing its errors) and returns the template body, or `null` when something needs fixing. */
  build: () => SalesInvoiceTemplate | null;
  showServerError: (error: unknown) => void;
}

/** Client checks and the template body of a recurring profile: the invoice body without its date, plus `dueDays`. */
export function validateTemplate(draft: Omit<InvoiceDraft, 'date' | 'dueDate' | 'customerReferenceDate'> & { dueDays: string }): {
  template: SalesInvoiceTemplate | null;
  errors: FormErrors;
} {
  const { dueDays, ...rest } = draft;
  const built = validateInvoice({ ...rest, type: 'sales_invoice', date: todayIso(), dueDate: '', customerReferenceDate: '' });
  const errors = { ...built.errors };
  const days = dueDays.trim();
  if (days !== '' && !(/^\d{1,3}$/.test(days) && Number(days) <= 365)) errors['dueDays'] = encodeFieldIssue({ code: 'TOO_LARGE', params: { max: 365 } });
  if (!built.body || Object.keys(errors).length > 0) return { template: null, errors };
  const { date: _date, dueDate: _dueDate, customerReferenceDate: _refDate, lines, ...header } = built.body as SalesDocumentWriteBody & { dueDate?: string; customerReferenceDate?: string | null };
  void _date;
  void _dueDate;
  void _refDate;
  const template: SalesInvoiceTemplate = {
    ...header,
    ...(days === '' ? {} : { dueDays: Number(days) }),
    lines: lines.map(({ sourceLineId: _source, ...line }) => {
      void _source;
      return line;
    }),
  };
  return { template, errors };
}
