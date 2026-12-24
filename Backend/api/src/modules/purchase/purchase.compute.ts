import {
  computePurchaseTax,
  SalesTaxError,
  type PurchaseLineInput,
  type PurchaseTaxContext,
  type PurchaseTaxResult,
} from '@books/shared';

import { AppError } from '../../common/errors.js';

/**
 * T-1402: the one place the server calls the shared purchase tax computation (ITC and RCM on top
 * of `computeSalesTax`). A refusal from the pure function becomes the matching typed error;
 * nothing else is caught here. Money stays in decimal strings end to end (HANDOFF section 9.7).
 */
export function computeForSave(ctx: PurchaseTaxContext, lines: PurchaseLineInput[]): PurchaseTaxResult {
  try {
    return computePurchaseTax(ctx, lines);
  } catch (err) {
    if (err instanceof SalesTaxError) {
      if (err.reason === 'SALES_DISCOUNT_INVALID') throw new AppError('PURCHASE_DISCOUNT_INVALID', { lineNo: Number(err.params.lineNo ?? 0) });
      throw new AppError('PURCHASE_PLACE_OF_SUPPLY_INVALID', { code: String(err.params.code ?? '') });
    }
    throw err;
  }
}

/** `date` plus `days` calendar days, both YYYY-MM-DD (UTC arithmetic on a date string, no clock). */
export function addDaysIso(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** T-1401 D2: the duplicate-detection key of a supplier bill number: trimmed, whitespace removed, lower-cased. */
export function supplierBillKeyOf(number: string): string {
  return number.trim().replace(/\s+/g, '').toLowerCase();
}
