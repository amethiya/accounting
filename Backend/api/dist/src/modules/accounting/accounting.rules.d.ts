import { Decimal } from 'decimal.js';
import type { VoucherInput, VoucherLineInput, VoucherType } from './accounting.types.js';
import type { PostingLedger } from '../masters/masters.service.js';
export declare function isManualType(type: VoucherType): boolean;
export declare function isValidIsoDate(value: string): boolean;
export declare function addDays(date: string, days: number): string;
export interface FyBounds {
    startDate: string;
    endDate: string;
    label: string;
    token: string;
}
/**
 * D6: the financial year containing `date`, from the company's FY start month.
 * Start = the latest 1st of that month on or before the date; end = start +
 * 1 year - 1 day. A calendar-year FY (start month 1) is labelled with the
 * single year (`2026`, token `26`) rather than `2026-26`.
 */
export declare function financialYearOf(date: string, startMonth: number): FyBounds;
/** D17: the latest date a voucher may carry: the end of the FY after the one containing today. */
export declare function maxVoucherDate(today: string, startMonth: number): string;
export interface NormalisedLine {
    ledgerId: string;
    debit: Decimal;
    credit: Decimal;
    narration: string | null;
    projectId: string | null;
    costCentreId: string | null;
}
export interface Totals {
    debit: Decimal;
    credit: Decimal;
}
/** Line count, field formats and the one-side rule. Throws typed errors; returns the normalised lines. */
export declare function normaliseLines(lines: VoucherLineInput[]): NormalisedLine[];
export declare function totalsOf(lines: NormalisedLine[]): Totals;
/** HANDOFF §9.1 in the service (the deferred DB trigger is the second line). */
export declare function assertBalanced(totals: Totals): void;
export declare function assertHeaderShape(input: Pick<VoucherInput, 'date' | 'referenceDate' | 'narration' | 'reference'>): void;
/** Every ledger exists in this company and is active (with its group). */
export declare function assertPostableLedgers(lines: NormalisedLine[], ledgers: Map<string, PostingLedger>): void;
/**
 * D10: the defining rule of each manual type, and nothing else.
 * payment = a credit line on cash/bank; receipt = a debit line on cash/bank;
 * contra = every line on cash/bank; journal = unrestricted.
 */
export declare function assertTypeRule(type: VoucherType, lines: NormalisedLine[], ledgers: Map<string, PostingLedger>): void;
export declare function assertTypeAllowed(type: VoucherType, hasSource: boolean): void;
/** Swaps the side of every line (D16). */
export declare function swapSides(lines: NormalisedLine[]): NormalisedLine[];
