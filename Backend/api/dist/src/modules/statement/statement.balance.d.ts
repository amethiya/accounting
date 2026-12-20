import type { StatementBalanceCheck } from '@books/shared';
/**
 * Running-balance check (T-0402 *Algorithms*). Pure, `decimal.js` only.
 *
 * Rows are FLAGGED, never corrected (HANDOFF §6.3, §9.1 spirit). Both printed
 * directions are evaluated — ascending (printed = chronological) and
 * descending (printed = newest first) — and the one with fewer mismatches
 * wins; a tie keeps ascending.
 */
export interface BalanceRowInput {
    debit: string | null;
    credit: string | null;
    balance: string | null;
}
export interface BalanceCheckResult {
    /** Same length and order as the input (printed order). */
    mismatches: boolean[];
    mismatchCount: number;
    check: StatementBalanceCheck;
    direction: 'ascending' | 'descending';
}
export declare function checkRunningBalance(rows: BalanceRowInput[], openingBalance: string | null, closingBalance: string | null): BalanceCheckResult;
