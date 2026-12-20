import {
  computeExpenseTax,
  ExpenseTaxError,
  SalesTaxError,
  type ExpenseLineCalcInput,
  type ExpenseTaxContext,
  type ExpenseTaxResult,
} from '@books/shared';

import { AppError } from '../../common/errors.js';

/**
 * T-1503: the one place the server calls the shared expense tax computation (a thin mapping onto
 * `computePurchaseTax`). A refusal from the pure function becomes the matching typed error; nothing else
 * is caught here. Money stays in decimal strings end to end (HANDOFF section 9.7). No GST arithmetic here.
 */
export function computeForSave(ctx: ExpenseTaxContext, lines: ExpenseLineCalcInput[]): ExpenseTaxResult {
  try {
    return computeExpenseTax(ctx, lines);
  } catch (err) {
    if (err instanceof ExpenseTaxError) throw new AppError(err.reason, { lineNo: Number(err.params.lineNo ?? 0) });
    if (err instanceof SalesTaxError) throw new AppError('EXPENSE_PLACE_OF_SUPPLY_INVALID', { code: String(err.params.code ?? '') });
    throw err;
  }
}

/** `date` plus `days` calendar days, both YYYY-MM-DD (UTC arithmetic on a date string, no clock). */
export function addDaysIso(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** T-1501 D10: the duplicate-detection key of a vendor bill number: trimmed, whitespace removed, lower-cased. */
export function vendorBillKeyOf(number: string): string {
  return number.trim().replace(/\s+/g, '').toLowerCase();
}
