import type { PoolClient } from 'pg';
export interface PartyRow {
    id: string;
    status: 'active' | 'inactive';
    isSystem: boolean;
    createdAt: string;
    updatedAt: string;
    name: string;
    partyType: 'customer' | 'supplier' | 'both';
    legalName: string | null;
    gstin: string | null;
    pan: string | null;
    stateCode: string;
    phone: string | null;
    email: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    pincode: string | null;
    /**
     * Sourced from the party's control ledger (`ledgers.opening_balance` /
     * `opening_dr_cr` via `ledger_id`), not from a column on `parties` —
     * `parties` has no such columns (2026-08-27 architect decision, T-0301
     * addendum: the control ledger is the single source of truth). Defaults
     * to `0`/`dr` when `ledgerId` is null (should not happen in practice).
     */
    openingBalance: string;
    openingDrCr: 'dr' | 'cr';
    creditDays: number | null;
    /** T-1301 D10: decimal string, or null when no limit is set. */
    creditLimit: string | null;
    ledgerId: string | null;
}
export interface ListPartiesFilter {
    companyId: string;
    status: 'active' | 'inactive' | 'all';
    search?: string;
    /** A `supplier`/`customer` filter also matches `both` (T-0301 — a "both" party must never be silently missing from either picker). */
    type?: 'customer' | 'supplier' | 'both';
    page: number;
    pageSize: number;
    sortColumn: 'name' | 'created_at';
    sortDir: 'asc' | 'desc';
}
export declare function listParties(client: PoolClient, filter: ListPartiesFilter): Promise<{
    rows: PartyRow[];
    total: number;
}>;
export declare function findPartyById(client: PoolClient, companyId: string, id: string): Promise<PartyRow | null>;
export interface InsertPartyInput {
    companyId: string;
    name: string;
    partyType: string;
    legalName: string | null;
    gstin: string | null;
    pan: string | null;
    stateCode: string;
    phone: string | null;
    email: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    pincode: string | null;
    creditDays: number | null;
    creditLimit: string | null;
    ledgerId: string;
}
export declare function insertParty(client: PoolClient, input: InsertPartyInput): Promise<PartyRow>;
export interface UpdatePartyInput {
    name?: string;
    partyType?: string;
    legalName?: string | null;
    gstin?: string | null;
    pan?: string | null;
    stateCode?: string;
    phone?: string | null;
    email?: string | null;
    addressLine1?: string | null;
    addressLine2?: string | null;
    city?: string | null;
    pincode?: string | null;
    creditDays?: number | null;
    creditLimit?: string | null;
}
export declare function updateParty(client: PoolClient, companyId: string, id: string, patch: UpdatePartyInput): Promise<PartyRow | null>;
export declare function updatePartyStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<PartyRow | null>;
export interface PartyNameRow {
    id: string;
    name: string;
    legalName: string | null;
}
/**
 * Active parties' names only, for the Statement Engine's exact-match
 * auto-link (T-0402). Read-only; deliberately no other columns.
 */
export declare function listActivePartyNames(client: PoolClient, companyId: string): Promise<PartyNameRow[]>;
export interface SupplierMatchRow {
    id: string;
    name: string;
    legalName: string | null;
    gstin: string | null;
}
/** T-1505: active supplier and both-type parties with the fields receipt vendor matching needs. Read-only. */
export declare function listActiveSuppliersForMatching(client: PoolClient, companyId: string): Promise<SupplierMatchRow[]>;
/** What statement posting needs about a party: its control ledger and whether both are usable (T-0803). */
export interface PartyPostingTargetRow {
    id: string;
    status: 'active' | 'inactive';
    ledgerId: string | null;
    /** The ledger and its group are both active. */
    ledgerActive: boolean;
}
export declare function findPostingTargets(client: PoolClient, companyId: string, ids: string[]): Promise<PartyPostingTargetRow[]>;
/** The inverse of `findPostingTargets`: the party that owns each control ledger (T-4202 D6). */
export interface PartyByLedgerRow {
    partyId: string;
    ledgerId: string;
    name: string;
    type: string;
}
/** T-4203: every party that has a control ledger (optionally just one party), for the settle-on-account list. */
export declare function listWithLedgers(client: PoolClient, companyId: string, partyId?: string): Promise<PartyByLedgerRow[]>;
export declare function findByLedgerIds(client: PoolClient, companyId: string, ledgerIds: string[]): Promise<PartyByLedgerRow[]>;
/** T-1710: the slim party record the outstanding reports need. */
export interface ReportPartyRow {
    id: string;
    name: string;
    gstin: string | null;
    partyType: 'customer' | 'supplier' | 'both';
    creditDays: number | null;
    email: string | null;
    phone: string | null;
    ledgerId: string | null;
}
export declare function listForReports(client: PoolClient, companyId: string, filter: {
    ids?: string[] | undefined;
    types?: Array<'customer' | 'supplier' | 'both'> | undefined;
}): Promise<ReportPartyRow[]>;
