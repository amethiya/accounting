import type { PoolClient } from 'pg';
/**
 * Read-side SQL for the accounting API (T-0802). Every statement carries an
 * explicit `company_id` on top of forced RLS (HANDOFF §9.8). Everything that
 * means "in the books" reads `posted_voucher_lines` (T-0801 D2); NUMERIC leaves
 * the database as text and dates as text, so nothing here becomes a JS number
 * or a JS Date (HANDOFF §9.7). Sums happen in Postgres; the service adds them
 * further only with decimal.js.
 */
/**
 * Display names for the people on a voucher. `users` is the global identity
 * table, read by name only (the Statement module reads it the same way).
 */
export declare function listUserNames(client: PoolClient, ids: string[]): Promise<Map<string, string>>;
export interface VoucherListRow {
    id: string;
    type: string;
    status: string;
    date: string;
    number: string | null;
    narration: string | null;
    reference: string | null;
    amount: string;
    version: number;
    sourceModule: string;
    sourceType: string | null;
    sourceId: string | null;
    sourceGroupId: string | null;
    reversesVoucherId: string | null;
    reversedByVoucherId: string | null;
    createdBy: string;
    postedAt: string | null;
}
export interface VoucherFilter {
    statuses: string[];
    type?: string | undefined;
    dateFrom?: string | undefined;
    dateTo?: string | undefined;
    ledgerId?: string | undefined;
    /** Already escaped for ILIKE; wrapped in `%` here. */
    searchPattern?: string | undefined;
}
/** `orderBy` is built by the service from a whitelist, never from client text. */
export declare function listVoucherRows(client: PoolClient, companyId: string, filter: VoucherFilter, orderBy: string, page: number, pageSize: number): Promise<{
    rows: VoucherListRow[];
    total: number;
}>;
export interface LineWithVoucher {
    voucherId: string;
    lineNo: number;
    ledgerId: string;
    debit: string;
    credit: string;
    narration: string | null;
    projectId: string | null;
    costCentreId: string | null;
}
/** Current lines of many vouchers at once (the day book page). */
export declare function listCurrentLinesFor(client: PoolClient, companyId: string, voucherIds: string[]): Promise<LineWithVoucher[]>;
/** Σ debit and Σ credit of POSTED lines in a date range (the day book footer). */
export declare function postedTotals(client: PoolClient, companyId: string, range: {
    dateFrom: string;
    dateTo: string;
    type?: string | undefined;
}): Promise<{
    debit: string;
    credit: string;
}>;
export interface LedgerSums {
    /** Σ over every posted line up to `to`. */
    debitAll: string;
    creditAll: string;
    /** Σ over posted lines from `since` up to `to` (income and expense ledgers restart at the FY start). */
    debitSince: string;
    creditSince: string;
}
/**
 * Per-ledger sums of posted lines dated on or before `to` (null = no upper
 * bound), both overall and since `since`. One aggregate in Postgres.
 */
export declare function sumByLedger(client: PoolClient, companyId: string, range: {
    to: string | null;
    since: string | null;
    ledgerId?: string | undefined;
}): Promise<Map<string, LedgerSums>>;
/** Σ debit and Σ credit per ledger over [from, to] inclusive. */
export declare function movementByLedger(client: PoolClient, companyId: string, range: {
    from: string;
    to: string;
    ledgerId?: string | undefined;
}): Promise<Map<string, {
    debit: string;
    credit: string;
}>>;
/** T-1907: Σ debit and Σ credit per ledger over [from, to] inclusive, for the given ledgers only (one grouped query). */
export declare function movementForLedgers(client: PoolClient, companyId: string, ledgerIds: readonly string[], range: {
    from: string;
    to: string;
}): Promise<{
    ledgerId: string;
    debit: string;
    credit: string;
}[]>;
/**
 * T-1705 D7: every line of every posted, non-voided voucher dated in the range that has at least one line on a flagged
 * (non-cash expense) ledger. Signed, debit positive. The service splits flagged, counter, cash and P&L lines.
 */
export declare function nonCashCounterLines(client: PoolClient, companyId: string, range: {
    from: string;
    to: string;
}, flaggedLedgerIds: string[]): Promise<{
    voucherId: string;
    ledgerId: string;
    amount: string;
}[]>;
export interface StatementDbRow {
    voucherId: string;
    date: string;
    type: string;
    number: string | null;
    financialYearId: string;
    narration: string | null;
    debit: string;
    credit: string;
    /** Running Σ(debit - credit) from the start of the range (restarting per FY for income and expense). */
    cumulative: string;
    counterLedgerIds: string[];
    counterLedgerCount: number;
}
/**
 * One page of a ledger's posted lines with a window-function running total
 * (T-0802 D8). `restartPerFy` partitions the window by financial year for
 * income and expense ledgers.
 */
export declare function listStatementRows(client: PoolClient, companyId: string, q: {
    ledgerId: string;
    from: string;
    to: string;
    restartPerFy: boolean;
    page: number;
    pageSize: number;
}): Promise<{
    rows: StatementDbRow[];
    total: number;
}>;
/** Rows in the range, for the page count when the requested page is past the end. */
export declare function countStatementRows(client: PoolClient, companyId: string, q: {
    ledgerId: string;
    from: string;
    to: string;
}): Promise<number>;
export declare function hasPostedVouchers(client: PoolClient, companyId: string): Promise<boolean>;
export interface FinancialYearRow {
    id: string;
    label: string;
    startDate: string;
    endDate: string;
    status: 'open' | 'closed';
}
export declare function listFinancialYears(client: PoolClient, companyId: string): Promise<FinancialYearRow[]>;
export interface MoneyBookSums {
    beforeDebit: string;
    beforeCredit: string;
    rangeDebit: string;
    rangeCredit: string;
}
/**
 * Σ debit / Σ credit of the posted lines of a SET of ledgers: everything before `from` (the opening movement) and
 * inside [from, to] (the totals). One aggregate in Postgres; the cash and bank ledgers are balance-sheet ledgers, so
 * there is no financial-year restart.
 */
export declare function moneyBookSums(client: PoolClient, companyId: string, q: {
    ledgerIds: string[];
    from: string;
    to: string;
}): Promise<MoneyBookSums>;
export interface MoneyBookDbRow {
    voucherId: string;
    date: string;
    type: string;
    number: string | null;
    narration: string | null;
    debit: string;
    credit: string;
    /** Running Σ(debit - credit) from the start of the range over the whole ledger set. */
    cumulative: string;
    counterLedgerIds: string[];
    counterLedgerCount: number;
}
/** One page of the posted lines of a ledger set with a window-function running total (same shape as the statement). */
export declare function listMoneyBookRows(client: PoolClient, companyId: string, q: {
    ledgerIds: string[];
    from: string;
    to: string;
    page: number;
    pageSize: number;
}): Promise<{
    rows: MoneyBookDbRow[];
    total: number;
}>;
/** Rows in the range for a ledger set (the page count when the requested page is past the end). */
export declare function countMoneyBookRows(client: PoolClient, companyId: string, q: {
    ledgerIds: string[];
    from: string;
    to: string;
}): Promise<number>;
/** Number of posted vouchers of a type in a range (the register footer). */
export declare function countPostedVouchers(client: PoolClient, companyId: string, q: {
    dateFrom: string;
    dateTo: string;
    type: string;
}): Promise<number>;
