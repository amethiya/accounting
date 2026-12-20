import type { PoolClient } from 'pg';
/**
 * T-1505 data access for `expense_receipts` (upload, inbox, worker state, suggestion history). Plain SQL
 * through the caller's client, every statement scoped by `company_id`. No business logic: which rows a
 * caller may see is decided by the service and passed in as a `Visibility` filter.
 */
export type ReceiptStatus = 'queued' | 'processing' | 'extracted' | 'failed';
export interface ReceiptFull {
    id: string;
    expenseId: string | null;
    storageKey: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    status: ReceiptStatus;
    extraction: unknown;
    errorCode: string | null;
    attempts: number;
    processedAt: string | null;
    uploadedBy: string;
    createdAt: string;
    expenseNumber: string | null;
    expenseStatus: 'draft' | 'posted' | 'discarded' | 'voided' | null;
}
/**
 * Row filter for the `'uploader'` inbox rule (Q-EXP-12 B): unlinked receipts only by their uploader. The live rule is
 * company-wide (Q-EXP-12 A), in which case the service passes `null` (no row filter); see `RECEIPT_INBOX_VISIBILITY`.
 */
export interface Visibility {
    userId: string;
}
/**
 * The `'uploader'` visibility predicate as SQL, `$n` being the user id parameter (Q-EXP-12 B): an unlinked receipt is
 * visible to its uploader only; a receipt linked to an expense follows the expense (every `expenses.view` holder).
 * Unused while the inbox is company-wide.
 */
export declare function visibilitySql(v: Visibility, params: unknown[]): string;
export declare function findLive(client: PoolClient, companyId: string, id: string, v: Visibility | null, forUpdate?: boolean): Promise<ReceiptFull | null>;
/** The live receipt with this file hash anywhere in the company (visibility is applied by the caller). */
export declare function findLiveBySha(client: PoolClient, companyId: string, sha256: string): Promise<ReceiptFull | null>;
export interface InsertReceipt {
    id: string;
    expenseId: string | null;
    storageKey: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    uploadedBy: string;
}
export declare function insert(client: PoolClient, companyId: string, v: InsertReceipt): Promise<void>;
export interface ListFilter {
    /** `null` = company-wide (no row filter). */
    visibility: Visibility | null;
    /** Filter to this uploader (a user uuid). */
    uploaderId?: string | undefined;
    status?: ReceiptStatus | undefined;
    linked?: boolean | undefined;
    from?: string | undefined;
    to?: string | undefined;
    order: 'asc' | 'desc';
    page: number;
    pageSize: number;
}
export interface UploaderCount {
    id: string;
    count: number;
}
export declare function list(client: PoolClient, companyId: string, f: ListFilter): Promise<{
    rows: ReceiptFull[];
    total: number;
    uploaders: UploaderCount[];
}>;
export declare function userNames(client: PoolClient, ids: string[]): Promise<Map<string, string>>;
export declare function softDelete(client: PoolClient, companyId: string, id: string, userId: string): Promise<void>;
export declare function unlink(client: PoolClient, companyId: string, id: string): Promise<void>;
/** D10: a failed receipt goes back to the queue. */
export declare function resetForRetry(client: PoolClient, companyId: string, id: string): Promise<void>;
/** Worker phase 1: `processing` and one more attempt. */
export declare function markProcessing(client: PoolClient, companyId: string, id: string): Promise<void>;
export declare function markExtracted(client: PoolClient, companyId: string, id: string, extraction: unknown): Promise<void>;
export declare function markFailed(client: PoolClient, companyId: string, id: string, errorCode: string): Promise<void>;
/** D4 sweep, platform scope: ids only. Queued, or processing for longer than `staleMinutes`. */
export declare function listPending(client: PoolClient, staleMinutes: number): Promise<Array<{
    id: string;
    companyId: string;
    attempts: number;
}>>;
export interface HistoryHit {
    categoryId: string;
}
/**
 * D6: the first line's category of the most recent non-discarded expense, matched by party, or (no party)
 * by the same vendor GSTIN or normalised typed vendor name. Newest first; the caller checks the category is usable.
 */
export declare function lastCategoryCandidates(client: PoolClient, companyId: string, by: {
    partyId: string;
} | {
    vendorGstin: string | null;
    vendorNameKey: string | null;
}, limit?: number): Promise<string[]>;
/** Transaction-scoped advisory lock on (company, file hash): serialises concurrent uploads of the same bytes. */
export declare function lockSha(client: PoolClient, companyId: string, sha256: string): Promise<void>;
