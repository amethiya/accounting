import type { PoolClient } from 'pg';
export interface LedgerRow {
    id: string;
    status: 'active' | 'inactive';
    isSystem: boolean;
    createdAt: string;
    updatedAt: string;
    name: string;
    code: string | null;
    groupId: string;
    openingBalance: string;
    openingDrCr: 'dr' | 'cr';
    isNonCashExpense: boolean;
}
export interface ListLedgersFilter {
    companyId: string;
    status: 'active' | 'inactive' | 'all';
    search?: string;
    groupId?: string;
    page: number;
    pageSize: number;
    sortColumn: 'name' | 'code' | 'created_at';
    sortDir: 'asc' | 'desc';
}
export declare function listLedgers(client: PoolClient, filter: ListLedgersFilter): Promise<{
    rows: LedgerRow[];
    total: number;
}>;
export declare function findLedgerById(client: PoolClient, companyId: string, id: string): Promise<LedgerRow | null>;
/** Case-insensitive, matching the `(company_id, lower(name))` unique index. */
export declare function findLedgerByName(client: PoolClient, companyId: string, name: string): Promise<LedgerRow | null>;
export interface InsertLedgerInput {
    companyId: string;
    name: string;
    code: string | null;
    groupId: string;
    openingBalance: string;
    openingDrCr: 'dr' | 'cr';
    isSystem: boolean;
    isNonCashExpense?: boolean;
}
export declare function insertLedger(client: PoolClient, input: InsertLedgerInput): Promise<LedgerRow>;
export interface UpdateLedgerInput {
    name?: string;
    code?: string | null;
    groupId?: string;
    openingBalance?: string;
    openingDrCr?: 'dr' | 'cr';
    isNonCashExpense?: boolean;
}
export declare function updateLedger(client: PoolClient, companyId: string, id: string, patch: UpdateLedgerInput): Promise<LedgerRow | null>;
export declare function updateLedgerStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<LedgerRow | null>;
/** Whether this ledger is the control ledger of any row (any status) in the given table — used by the in-use checks. */
export declare function isControlLedgerOf(client: PoolClient, companyId: string, ledgerId: string, table: 'parties' | 'bank_accounts' | 'expense_categories', activeOnly?: boolean): Promise<boolean>;
/**
 * Insert-if-absent (`ON CONFLICT ... DO NOTHING`), same pattern and same
 * reason as `upsertSystemLedgerGroup` — idempotent provisioning that never
 * reverts a user's case-only rename. The id is resolved with a follow-up
 * `SELECT` when the row already existed.
 */
export declare function upsertSystemLedger(client: PoolClient, companyId: string, name: string, groupId: string): Promise<LedgerRow>;
/** What the voucher engine needs to know about a ledger it is asked to post to (T-0801 D10). */
export interface PostingLedgerRow {
    id: string;
    name: string;
    status: 'active' | 'inactive';
    groupId: string;
    groupStatus: 'active' | 'inactive';
    nature: 'asset' | 'liability' | 'income' | 'expense';
    isCashOrBank: boolean;
    /** T-0804: a party's control ledger, or any ledger under Sundry Debtors / Sundry Creditors. Receivables and payables belong on parties. */
    isPartyControl: boolean;
    /** T-0804: the ledger's group is, or sits under, Duties & Taxes (GST treatment belongs to M12). */
    inDutiesTaxes: boolean;
}
/**
 * The cash/bank test walks the group's ancestors, so a sub-group of Bank
 * Accounts counts, and a renamed system group still counts because the match
 * is on `system_key` (T-0801 D10, D11). Depth is bounded by the masters chain
 * limit; the `depth` guard only protects against a corrupt cycle.
 */
export declare function findPostingLedgers(client: PoolClient, companyId: string, ids: string[]): Promise<PostingLedgerRow[]>;
/** T-0802: a ledger with what the books need to compute a balance, joined to its group. */
export interface ReportLedgerRow {
    id: string;
    name: string;
    status: 'active' | 'inactive';
    groupId: string;
    groupName: string;
    nature: 'asset' | 'liability' | 'income' | 'expense';
    openingBalance: string;
    openingDrCr: 'dr' | 'cr';
    isNonCashExpense: boolean;
}
/** Every ledger of the company (or just `ids`), active or not: a deactivated ledger still has history. */
export declare function listReportLedgers(client: PoolClient, companyId: string, ids?: string[]): Promise<ReportLedgerRow[]>;
export interface CashBankLedgerRow {
    id: string;
    name: string;
    kind: 'cash' | 'bank';
}
/**
 * T-1503: the active cash and bank ledgers of the company (a ledger of an active group at or under Cash-in-Hand, Bank
 * Accounts or Bank OD/CC), cash first, then banks, each by name. Read-only.
 */
export declare function listCashBankLedgers(client: PoolClient, companyId: string): Promise<CashBankLedgerRow[]>;
