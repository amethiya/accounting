import { type ExpenseLineCalcInput, type ExpenseTaxContext, type ExpenseTaxResult } from '@books/shared';
/**
 * T-1503: the one place the server calls the shared expense tax computation (a thin mapping onto
 * `computePurchaseTax`). A refusal from the pure function becomes the matching typed error; nothing else
 * is caught here. Money stays in decimal strings end to end (HANDOFF section 9.7). No GST arithmetic here.
 */
export declare function computeForSave(ctx: ExpenseTaxContext, lines: ExpenseLineCalcInput[]): ExpenseTaxResult;
/** `date` plus `days` calendar days, both YYYY-MM-DD (UTC arithmetic on a date string, no clock). */
export declare function addDaysIso(date: string, days: number): string;
/** T-1501 D10: the duplicate-detection key of a vendor bill number: trimmed, whitespace removed, lower-cased. */
export declare function vendorBillKeyOf(number: string): string;
