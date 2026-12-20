import type { PoolClient } from 'pg';
import type { ReviewItemRow } from './review.types.js';
/**
 * T-1101 — the practice queue's SQL; no business rules (HANDOFF §3.1). Every
 * statement is scoped by `ca_firm_id = $firm` on top of the `ca_firm` RLS
 * branch of review_items (T-1001), which also limits reads to actively engaged
 * clients. Reads join `companies` and `users` for display (T-1101 D5) and read
 * `ca_firm_client_staff` for the staff rule; nothing here writes except the
 * firm SLA setting. Values are always bound parameters; the only text spliced
 * into SQL is a column name or a state taken from a closed set.
 */
export type QueueSortColumn = 'submitted_at' | 'document_date' | 'amount' | 'state_changed_at';
export type QueueTab = 'submitted' | 'returned' | 'decided';
export interface QueueScope {
    firmId: string;
    userId: string;
    /** False = firm-wide reach; true = only the clients the user is assigned to. */
    staffOnly: boolean;
    /** Modules whose `.view` the caller holds (D2); empty = nothing visible. */
    viewModules: string[];
    companyIds?: string[] | undefined;
    documentTypes?: string[] | undefined;
    dateFrom?: string | undefined;
    dateTo?: string | undefined;
    amountMin?: string | undefined;
    amountMax?: string | undefined;
    clean?: boolean | undefined;
    overSla?: boolean | undefined;
    search?: string | undefined;
}
export interface QueueRow {
    item: ReviewItemRow;
    sortValue: string;
    company: {
        id: string;
        name: string;
        gstin: string | null;
    };
    submitterName: string;
    ageHours: number;
    overSla: boolean;
    canApprove: boolean;
}
/** ONE statement per page (D5): the page is cut from `review_items` first, then joined for display. */
export declare function listQueue(client: PoolClient, scope: QueueScope, tab: QueueTab, sort: {
    column: QueueSortColumn;
    dir: 'asc' | 'desc';
}, after: {
    value: string;
    id: string;
} | null, approveModules: string[], limit: number): Promise<QueueRow[]>;
export interface SummaryRow {
    submittedCount: number;
    submittedTotal: string;
    overSla: number;
    clean: number;
    oldestSubmittedAt: string | null;
    returnedCount: number;
    byType: {
        documentType: string;
        count: number;
    }[];
    slaHours: number;
}
/** ONE aggregate statement (D7) over the same visibility predicate, submitted + returned only. */
export declare function summarise(client: PoolClient, scope: QueueScope): Promise<SummaryRow>;
export interface AgeingClientRow {
    companyId: string;
    submitted: number;
    overSla: number;
    oldestSubmittedAt: string | null;
    lastSubmittedAt: string | null;
    lt24h: number;
    h24to72: number;
    d3to7: number;
    gt7d: number;
}
/** T-2703 - submitted items grouped per client, with absolute age buckets, over the same visibility predicate as `summarise`. */
export declare function ageingByClient(client: PoolClient, scope: QueueScope): Promise<AgeingClientRow[]>;
export interface ClientFacetFilter {
    firmId: string;
    userId: string;
    staffOnly: boolean;
    viewModules: string[];
    search?: string | undefined;
    withPending: boolean;
}
export interface ClientFacetRow {
    company: {
        id: string;
        name: string;
        gstin: string | null;
    };
    submittedCount: number;
    oldestSubmittedAt: string | null;
    /** Sort key (name) for the cursor. */
    name: string;
}
/**
 * D8 — reachable, actively engaged companies keyset-paged by (name, id). The per-client count is a LATERAL
 * over the company-state index for the rows of the page only, never a group-by over every item.
 */
export declare function listClients(client: PoolClient, f: ClientFacetFilter, after: {
    name: string;
    id: string;
} | null, limit: number): Promise<ClientFacetRow[]>;
export interface FirmSettingsRow {
    caFirmId: string;
    version: number;
    slaHours: number;
    updatedAt: string;
    updatedBy: string | null;
    updatedByName: string | null;
}
export declare function findFirmSettings(client: PoolClient, firmId: string): Promise<FirmSettingsRow | null>;
/** First write for a firm: false when another request created the row first. */
export declare function insertFirmSettings(client: PoolClient, firmId: string, slaHours: number, userId: string): Promise<boolean>;
/** Optimistic update: false when the stored version is not `expectedVersion`. */
export declare function updateFirmSettings(client: PoolClient, firmId: string, expectedVersion: number, slaHours: number, userId: string): Promise<boolean>;
