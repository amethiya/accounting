import { type SalesTaxResult, type TaxContext, type TaxLineInput } from '@books/shared';
/**
 * T-1302: the one place the server calls the shared GST computation. A refusal from the pure
 * function becomes the matching typed error; nothing else is caught here. Money stays in
 * decimal strings end to end (HANDOFF section 9.7).
 */
export declare function computeForSave(ctx: TaxContext, lines: TaxLineInput[]): SalesTaxResult;
/** `date` plus `days` calendar days, both YYYY-MM-DD (UTC arithmetic on a date string, no clock). */
export declare function addDaysIso(date: string, days: number): string;
