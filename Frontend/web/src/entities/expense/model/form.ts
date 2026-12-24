import { PLACE_OF_SUPPLY_CODES, computeExpenseTax, gstinShape } from '@books/shared';
import type {
  ExpenseCategoryOption,
  ExpenseDetail,
  ExpenseItcEligibility,
  ExpenseLineCalcInput,
  ExpenseLineInput,
  ExpensePaymentMode,
  ExpenseTaxResult,
  TaxRateResponse,
} from '@books/shared';

import type { ExpenseWriteBody } from '../../../shared/api/expenses.js';
import { encodeFieldIssue } from '../../../shared/i18n/index.js';
import { completeTypedAmount, normalizeDecimalInput } from '../../../shared/lib/money.js';

/** A supplier party as the form carries it. */
export interface ExpensePartyOption {
  id: string;
  name: string;
  gstin: string | null;
  stateCode: string;
  creditDays: number | null;
}

export interface ExpenseLineState {
  key: string;
  categoryId: string;
  description: string;
  /** What the operator typed: 2 dp, inclusive or exclusive of GST per the header switch. */
  amount: string;
  /** Empty = "No GST" (first option, T-1511 D4). */
  taxRateId: string;
  /** Reverse charge on this line (Q-GST-07 A); needs a tax rate. */
  reverseCharge: boolean;
  /** Input tax credit treatment (Q-GST-05 A); `eligible` unless the operator or reviewer says otherwise. */
  itc: ExpenseItcEligibility;
  /** Display only: the line number the server gave this line (0 for a new one), to match its issues. */
  serverLineNo: number;
}

let counter = 0;
const nextKey = (): string => `x${Date.now().toString(36)}${(counter += 1)}`;

export const newExpenseLine = (): ExpenseLineState => ({
  key: nextKey(),
  categoryId: '',
  description: '',
  amount: '',
  taxRateId: '',
  reverseCharge: false,
  itc: 'eligible',
  serverLineNo: 0,
});

/** Drops trailing zeros of the fraction, never below `minDp` digits. String edits only. */
export function trimDecimal(value: string, minDp = 0): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) return value;
  let fraction = (match[3] ?? '').padEnd(minDp, '0');
  while (fraction.length > minDp && fraction.endsWith('0')) fraction = fraction.slice(0, -1);
  return `${match[1] ?? ''}${match[2] ?? '0'}${fraction ? `.${fraction}` : ''}`;
}

export function expenseLinesFromDetail(doc: ExpenseDetail): ExpenseLineState[] {
  if (doc.lines.length === 0) return [newExpenseLine()];
  return doc.lines.map((l) => ({
    key: nextKey(),
    categoryId: l.category.id,
    description: l.description ?? '',
    amount: trimDecimal(l.amount, 2),
    taxRateId: l.taxRate?.id ?? '',
    reverseCharge: l.reverseCharge,
    itc: l.itcEligibility,
    serverLineNo: l.lineNo,
  }));
}

/** A line the user has not started: no category and no amount. Ignored on save, so the trailing empty row never blocks. */
export const isBlankExpenseLine = (l: ExpenseLineState): boolean => l.categoryId === '' && l.amount.trim() === '';

const DECIMAL_2 = /^\d{1,16}(\.\d{1,2})?$/;

export const normalizeGstin = (raw: string): string => raw.trim().toUpperCase();
export const isValidGstin = (raw: string): boolean => gstinShape.safeParse(normalizeGstin(raw)).success;

/** The vendor's state: from the picked party, else the first two digits of a typed GSTIN, else the typed state, else null. */
export function vendorStateOf(draft: Pick<ExpenseDraft, 'party' | 'vendorGstin' | 'vendorStateCode'>): string | null {
  if (draft.party) return draft.party.stateCode || null;
  const gstin = normalizeGstin(draft.vendorGstin);
  if (gstin.length >= 2 && /^\d{2}/.test(gstin) && PLACE_OF_SUPPLY_CODES.includes(gstin.slice(0, 2))) return gstin.slice(0, 2);
  return draft.vendorStateCode || null;
}

export interface ExpenseDraft {
  date: string;
  paymentMode: ExpensePaymentMode;
  paidFromLedgerId: string;
  party: ExpensePartyOption | null;
  /** A typed vendor (paid expenses only, no party picked). */
  vendorName: string;
  vendorGstin: string;
  vendorStateCode: string;
  vendorBillNumber: string;
  vendorBillDate: string;
  dueDate: string;
  placeOfSupply: string;
  pricesIncludeTax: boolean;
  roundOffEnabled: boolean;
  reference: string;
  notes: string;
  /** M21: the cost centre of the whole expense; empty for none. */
  costCentreId: string;
  /** When false (the company has no GSTIN) reverse charge cannot be sent (T-1401 D6). */
  recipientRegistered: boolean;
  lines: ExpenseLineState[];
}

export type FormErrors = Record<string, string>;

/** Client-side checks before a save; the server stays authoritative. Field paths mirror the API's (`lines.0.amount`). */
export function validateExpense(draft: ExpenseDraft): {
  body: ExpenseWriteBody | null;
  errors: FormErrors;
} {
  const errors: FormErrors = {};
  const payable = draft.paymentMode === 'payable';
  if (!draft.date) errors['date'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (payable && !draft.party) errors['partyId'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (!payable && !draft.paidFromLedgerId) errors['paidFromLedgerId'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (!draft.party && draft.vendorGstin.trim() !== '' && !isValidGstin(draft.vendorGstin)) errors['vendorGstin'] = encodeFieldIssue({ code: 'GSTIN_INVALID' });
  if (draft.vendorBillDate && draft.date && draft.vendorBillDate > draft.date) errors['vendorBillDate'] = encodeFieldIssue({ code: 'DATE_RANGE_INVALID' });
  if (payable && draft.dueDate && draft.date && draft.dueDate < (draft.vendorBillDate || draft.date)) errors['dueDate'] = encodeFieldIssue({ code: 'DATE_RANGE_INVALID' });
  const lines = draft.lines.filter((l) => !isBlankExpenseLine(l));
  lines.forEach((l, i) => {
    if (!l.categoryId) errors[`lines.${i}.categoryId`] = encodeFieldIssue({ code: 'REQUIRED' });
    const amount = l.amount.trim();
    if (amount === '') errors[`lines.${i}.amount`] = encodeFieldIssue({ code: 'REQUIRED' });
    else if (!DECIMAL_2.test(amount))
      errors[`lines.${i}.amount`] = encodeFieldIssue({
        code: 'RATE_FORMAT_INVALID',
      });
    else if (!/[1-9]/.test(amount))
      errors[`lines.${i}.amount`] = encodeFieldIssue({
        code: 'TOO_SMALL',
        params: { min: 0.01 },
      });
    if (l.reverseCharge && !l.taxRateId) errors[`lines.${i}.taxRateId`] = encodeFieldIssue({ code: 'REQUIRED' });
  });
  if (lines.length === 0) errors['lines'] = encodeFieldIssue({ code: 'TOO_FEW', params: { min: 1 } });
  if (Object.keys(errors).length > 0) return { body: null, errors };

  const typedVendor = !draft.party;
  const state = typedVendor && !draft.vendorGstin.trim() && draft.vendorStateCode ? draft.vendorStateCode : null;
  const body: ExpenseWriteBody = {
    date: draft.date,
    paymentMode: draft.paymentMode,
    ...(payable ? {} : { paidFromLedgerId: draft.paidFromLedgerId }),
    ...(draft.party ? { partyId: draft.party.id } : {}),
    ...(typedVendor && draft.vendorName.trim() ? { vendorName: draft.vendorName.trim() } : {}),
    ...(typedVendor && draft.vendorGstin.trim() ? { vendorGstin: normalizeGstin(draft.vendorGstin) } : {}),
    ...(state ? { vendorStateCode: state } : {}),
    vendorBillNumber: draft.vendorBillNumber.trim() || null,
    vendorBillDate: draft.vendorBillNumber.trim() ? draft.vendorBillDate || draft.date : null,
    ...(payable && draft.dueDate ? { dueDate: draft.dueDate } : {}),
    placeOfSupply: draft.placeOfSupply,
    pricesIncludeTax: draft.pricesIncludeTax,
    roundOffEnabled: draft.roundOffEnabled,
    reference: draft.reference.trim() || null,
    notes: draft.notes.trim() || null,
    ...(draft.costCentreId ? { costCentreId: draft.costCentreId } : {}),
    lines: lines.map((l): ExpenseLineInput => ({
      categoryId: l.categoryId,
      description: l.description.trim() || null,
      amount: l.amount.trim(),
      ...(l.taxRateId ? { taxRateId: l.taxRateId } : {}),
      reverseCharge: draft.recipientRegistered && Boolean(l.taxRateId) ? l.reverseCharge : false,
      itcEligibility: l.itc,
    })),
  };
  return { body, errors };
}

/**
 * Server problems keyed for the form. A coded field problem keeps its path (`lines.2.amount`); a line-level reason
 * (`EXPENSE_CATEGORY_INVALID { lineNo }` and friends) lands on that line's own cell (`lineNo` is 1-based and counts
 * the lines as sent, which the form sends without its blank rows).
 */
export function expenseServerFormErrors(
  fieldIssues:
    | Record<
        string,
        Array<{
          code: string;
          params?: Record<string, string | number> | undefined;
        }>
      >
    | undefined,
  reason: string | undefined,
  params: Record<string, string | number> | undefined,
  nonBlankRowIndexes: readonly number[],
): FormErrors {
  const out: FormErrors = {};
  for (const [path, issues] of Object.entries(fieldIssues ?? {})) {
    const first = issues[0];
    if (!first) continue;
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
  if (header)
    out[header] = encodeFieldIssue({
      code: reason === 'EXPENSE_PARTY_REQUIRED' ? 'REQUIRED' : 'INVALID',
    });
  return out;
}

/** Which cell of the line each server line reason points at. */
const LINE_REASON_CELL: Record<string, string> = {
  EXPENSE_CATEGORY_INVALID: 'categoryId',
  EXPENSE_CATEGORY_LEDGER_INVALID: 'categoryId',
  EXPENSE_TAX_RATE_INVALID: 'taxRateId',
  EXPENSE_RCM_NEEDS_TAX_RATE: 'taxRateId',
};

/** Header problems that have a field of their own. */
const HEADER_REASON_FIELD: Record<string, string> = {
  EXPENSE_PAID_FROM_INVALID: 'paidFromLedgerId',
  EXPENSE_PARTY_INVALID: 'partyId',
  EXPENSE_PARTY_REQUIRED: 'partyId',
  EXPENSE_VENDOR_GSTIN_INVALID: 'vendorGstin',
  EXPENSE_VENDOR_STATE_INVALID: 'vendorStateCode',
  EXPENSE_PLACE_OF_SUPPLY_INVALID: 'placeOfSupply',
  EXPENSE_VENDOR_BILL_DATE_INVALID: 'vendorBillDate',
  EXPENSE_DUE_DATE_INVALID: 'dueDate',
};

export const expenseNonBlankRows = (lines: readonly ExpenseLineState[]): number[] => lines.flatMap((l, i) => (isBlankExpenseLine(l) ? [] : [i]));

// ------------------------------------------------------------------ live totals

export interface ExpenseLiveInput {
  lines: readonly ExpenseLineState[];
  taxRates: readonly TaxRateResponse[];
  categories: readonly ExpenseCategoryOption[];
  draft: Pick<ExpenseDraft, 'party' | 'vendorGstin' | 'vendorStateCode' | 'placeOfSupply' | 'pricesIncludeTax' | 'roundOffEnabled'>;
  /** The company's own state (the typed vendor's fallback, as the server does). */
  companyStateCode: string | null;
  /** The company has a GSTIN (T-1401 D6). */
  recipientRegistered: boolean;
}

export interface ExpenseLiveTotals {
  result: ExpenseTaxResult;
  /** Grid row -> index in `result.lines`; rows missing from it are incomplete and not counted. */
  rowIndex: ReadonlyMap<number, number>;
}

const canonical = (raw: string): string | null => {
  const n = normalizeDecimalInput(completeTypedAmount(raw), 2);
  return n === null || n.startsWith('-') ? null : n;
};

/**
 * The live expense totals (T-1511 D5): the shared `computeExpenseTax` over every complete line, so the browser and the
 * server use one arithmetic. A line missing its category or amount is left out until it is complete. Returns `null` when
 * nothing can be computed (an invalid place of supply, or no complete line) or when the compute refuses the input; the
 * server's figures on save are the ones that count. Money stays decimal strings throughout.
 */
export function computeLiveExpenseTotals(input: ExpenseLiveInput): ExpenseLiveTotals | null {
  const { draft } = input;
  if (!PLACE_OF_SUPPLY_CODES.includes(draft.placeOfSupply)) return null;
  const vendorState = vendorStateOf(draft) ?? input.companyStateCode ?? draft.placeOfSupply;
  const vendorRegistered = draft.party ? Boolean(draft.party.gstin) : draft.vendorGstin.trim() !== '' && isValidGstin(draft.vendorGstin);
  const rates = new Map(input.taxRates.map((r) => [r.id, r]));
  const categories = new Map(input.categories.map((c) => [c.id, c]));
  const rowIndex = new Map<number, number>();
  const calc: ExpenseLineCalcInput[] = [];
  input.lines.forEach((l, row) => {
    const category = categories.get(l.categoryId);
    const amount = canonical(l.amount);
    if (!category || amount === null || !/[1-9]/.test(amount)) return;
    const taxRate = l.taxRateId ? rates.get(l.taxRateId) : undefined;
    if (l.taxRateId && !taxRate) return;
    rowIndex.set(row, calc.length);
    calc.push({
      ledgerId: category.ledger?.id ?? category.id,
      amount,
      taxRate: taxRate ? taxRate.rate : null,
      cessRate: taxRate ? taxRate.cessRate : null,
      reverseCharge: Boolean(taxRate) && input.recipientRegistered && l.reverseCharge,
      itcEligibility: l.itc,
    });
  });
  if (calc.length === 0) return null;
  try {
    const result = computeExpenseTax(
      {
        vendorStateCode: vendorState,
        placeOfSupply: draft.placeOfSupply,
        pricesIncludeTax: draft.pricesIncludeTax,
        roundOff: draft.roundOffEnabled,
        vendorRegistered,
        recipientRegistered: input.recipientRegistered,
      },
      calc,
    );
    return { result, rowIndex };
  } catch {
    return null;
  }
}
