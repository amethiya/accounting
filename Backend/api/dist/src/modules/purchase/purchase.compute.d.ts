import { type PurchaseLineInput, type PurchaseTaxContext, type PurchaseTaxResult } from '@books/shared';
/**
 * T-1402: the one place the server calls the shared purchase tax computation (ITC and RCM on top
 * of `computeSalesTax`). A refusal from the pure function becomes the matching typed error;
 * nothing else is caught here. Money stays in decimal strings end to end (HANDOFF section 9.7).
 */
export declare function computeForSave(ctx: PurchaseTaxContext, lines: PurchaseLineInput[]): PurchaseTaxResult;
/** `date` plus `days` calendar days, both YYYY-MM-DD (UTC arithmetic on a date string, no clock). */
export declare function addDaysIso(date: string, days: number): string;
/** T-1401 D2: the duplicate-detection key of a supplier bill number: trimmed, whitespace removed, lower-cased. */
export declare function supplierBillKeyOf(number: string): string;
