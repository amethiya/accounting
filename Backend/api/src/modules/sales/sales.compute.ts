import { computeSalesTax, SalesTaxError, type SalesTaxResult, type TaxContext, type TaxLineInput } from '@books/shared';

import { AppError } from '../../common/errors.js';

/**
 * T-1302: the one place the server calls the shared GST computation. A refusal from the pure
 * function becomes the matching typed error; nothing else is caught here. Money stays in
 * decimal strings end to end (HANDOFF section 9.7).
 */
export function computeForSave(ctx: TaxContext, lines: TaxLineInput[]): SalesTaxResult {
  try {
    return computeSalesTax(ctx, lines);
  } catch (err) {
    if (err instanceof SalesTaxError) {
      if (err.reason === 'SALES_DISCOUNT_INVALID') throw new AppError('SALES_DISCOUNT_INVALID', { lineNo: Number(err.params.lineNo ?? 0) });
      throw new AppError('SALES_PLACE_OF_SUPPLY_INVALID', { code: String(err.params.code ?? '') });
    }
    throw err;
  }
}

/** `date` plus `days` calendar days, both YYYY-MM-DD (UTC arithmetic on a date string, no clock). */
export function addDaysIso(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
