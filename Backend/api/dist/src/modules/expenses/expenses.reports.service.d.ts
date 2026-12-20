import { type ExpenseCategorySummaryQuery, type ExpenseCategorySummaryResponse, type ExpenseRegisterQuery, type ExpenseRegisterResponse, type SettlementBase } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1707 - the expense registers' read service. The reports module calls only these two functions. Each is
 * company-filtered, reads POSTED expenses only (T-1706 D1), and takes every total from SQL `SUM` over NUMERIC.
 * Category and ledger names come from the masters public service. No permission decisions here (T-1701 D3).
 */
export interface ExpenseReportCtx {
    client: PoolClient;
    companyId: string;
}
export declare function expenseRegister(ctx: ExpenseReportCtx, q: ExpenseRegisterQuery): Promise<ExpenseRegisterResponse>;
export declare function expenseCategorySummary(ctx: ExpenseReportCtx, q: ExpenseCategorySummaryQuery): Promise<ExpenseCategorySummaryResponse>;
/** T-1710 D2: payable expenses that may be open as at `asOf` (no adjustments exist for expenses); keyset pages of 5,000, uncapped. */
export declare function listPayablesForAgeing(ctx: ExpenseReportCtx, args: {
    asOf: string;
    partyIds?: string[] | undefined;
}): Promise<SettlementBase[]>;
