import type { PoolClient } from 'pg';
/**
 * Raw, parameterised SQL against the per-request client (`request.pg`),
 * exactly like `tenancy.repository.ts` — every query here runs behind
 * forced row-level security, and several call sites need the exact
 * `company_id` filter visible rather than trusting RLS alone (HANDOFF §9.8:
 * "a query without a company filter is a bug").
 */
export interface LedgerGroupRow {
    id: string;
    status: 'active' | 'inactive';
    isSystem: boolean;
    createdAt: string;
    updatedAt: string;
    name: string;
    parentId: string | null;
    nature: 'asset' | 'liability' | 'income' | 'expense';
}
export interface ListLedgerGroupsFilter {
    companyId: string;
    status: 'active' | 'inactive' | 'all';
    search?: string;
    parentId?: string;
    nature?: string;
    page: number;
    pageSize: number;
    sortColumn: 'name' | 'nature' | 'created_at';
    sortDir: 'asc' | 'desc';
}
export declare function listLedgerGroups(client: PoolClient, filter: ListLedgerGroupsFilter): Promise<{
    rows: LedgerGroupRow[];
    total: number;
}>;
export declare function findLedgerGroupById(client: PoolClient, companyId: string, id: string): Promise<LedgerGroupRow | null>;
/** Case-insensitive lookup by name — used to resolve the seeded system groups (e.g. "Sundry Debtors") that control-ledger auto-creation targets. */
export declare function findLedgerGroupByName(client: PoolClient, companyId: string, name: string): Promise<LedgerGroupRow | null>;
/** T-0801 D11: system groups are found by their stable key, never by name (a user may rename them). */
export declare function findLedgerGroupBySystemKey(client: PoolClient, companyId: string, systemKey: string): Promise<LedgerGroupRow | null>;
export declare function listSystemGroupIds(client: PoolClient, companyId: string): Promise<Record<string, string>>;
export interface InsertLedgerGroupInput {
    companyId: string;
    name: string;
    nature: string;
    parentId: string | null;
    isSystem: boolean;
}
export declare function insertLedgerGroup(client: PoolClient, input: InsertLedgerGroupInput): Promise<LedgerGroupRow>;
export interface UpdateLedgerGroupInput {
    name?: string;
    nature?: string;
    parentId?: string | null;
}
export declare function updateLedgerGroup(client: PoolClient, companyId: string, id: string, patch: UpdateLedgerGroupInput): Promise<LedgerGroupRow | null>;
export declare function updateLedgerGroupStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<LedgerGroupRow | null>;
/** Ancestor chain by id, root first — used by the service's cycle check (capped at 32 hops there). */
export declare function findAncestorChain(client: PoolClient, companyId: string, startParentId: string): Promise<LedgerGroupRow[]>;
/** Whether the group has any child groups (any status) — used by the in-use / immutability checks. */
export declare function hasChildGroups(client: PoolClient, companyId: string, id: string, activeOnly?: boolean): Promise<boolean>;
/** Whether the group has any ledgers under it (any status) — used by the in-use / immutability checks. */
export declare function hasLedgers(client: PoolClient, companyId: string, groupId: string, activeOnly?: boolean): Promise<boolean>;
/**
 * Insert-if-absent (`ON CONFLICT ... DO NOTHING`) so provisioning is
 * idempotent WITHOUT reverting a user's case-only rename of a system row —
 * `DO UPDATE SET name = EXCLUDED.name` silently overwrote a rename on every
 * re-provisioning run, with no audit trail (T-0301 review finding). When the
 * row already exists the `INSERT ... RETURNING` produces nothing, so the id
 * is resolved with a follow-up `SELECT` on the same `(company_id,
 * lower(name))` unique index.
 */
export declare function upsertSystemLedgerGroup(client: PoolClient, companyId: string, name: string, nature: string, parentId: string | null, systemKey: string): Promise<LedgerGroupRow>;
/** T-0802: the whole group tree, for the trial balance. */
export interface ReportGroupRow {
    id: string;
    name: string;
    parentId: string | null;
    nature: 'asset' | 'liability' | 'income' | 'expense';
}
export declare function listReportGroups(client: PoolClient, companyId: string): Promise<ReportGroupRow[]>;
