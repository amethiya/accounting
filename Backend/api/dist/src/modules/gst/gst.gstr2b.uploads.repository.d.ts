import type { Gst2bRowListQuery, Gst2bSummary } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * SQL for `gst_2b_uploads` and `gst_2b_rows` (T-1905). Every statement carries an explicit `company_id` (HANDOFF 9.8)
 * on top of forced RLS. No business logic. Rows are insert-only (trigger); uploads are never deleted.
 */
export interface UploadRow {
    id: string;
    period: string | null;
    sourceFormat: 'json' | 'xlsx';
    storageKey: string;
    fileName: string;
    sizeBytes: number;
    sha256: string;
    status: 'queued' | 'processing' | 'ready' | 'failed';
    errorCode: string | null;
    attempts: number;
    isActive: boolean;
    supersededBy: string | null;
    rowCount: number;
    supplierCount: number;
    summary: unknown;
    uploadedBy: string;
    uploadedByName: string;
    uploadedAt: string;
    processedAt: string | null;
    discardedAt: string | null;
}
/** Serialises two uploads of the same bytes for one company, so the duplicate check is exact. */
export declare function lockSha(client: PoolClient, companyId: string, sha256: string): Promise<void>;
/** Serialises changes to the active upload of one month. */
export declare function lockPeriod(client: PoolClient, companyId: string, period: string): Promise<void>;
export declare function findActiveBySha(client: PoolClient, companyId: string, sha256: string): Promise<string | null>;
export declare function insertUpload(client: PoolClient, companyId: string, v: {
    id: string;
    sourceFormat: string;
    storageKey: string;
    fileName: string;
    sizeBytes: number;
    sha256: string;
    uploadedBy: string;
}): Promise<void>;
export declare function findUpload(client: PoolClient, companyId: string, id: string, forUpdate?: boolean): Promise<UploadRow | null>;
export declare function listUploads(client: PoolClient, companyId: string, q: {
    period?: string | undefined;
    status?: string | undefined;
    includeDiscarded: boolean;
    page: number;
    pageSize: number;
}): Promise<{
    rows: UploadRow[];
    total: number;
}>;
export declare function markProcessing(client: PoolClient, companyId: string, id: string): Promise<void>;
export declare function markFailed(client: PoolClient, companyId: string, id: string, errorCode: string, summary: Gst2bSummary | null): Promise<void>;
export declare function resetForRetry(client: PoolClient, companyId: string, id: string): Promise<void>;
/** Deactivates whichever upload of the month is active (other than `id`), pointing it at `id`. */
export declare function supersedeActive(client: PoolClient, companyId: string, period: string, id: string): Promise<string[]>;
export declare function markReady(client: PoolClient, companyId: string, id: string, v: {
    period: string;
    rowCount: number;
    supplierCount: number;
    summary: Gst2bSummary;
}): Promise<void>;
export interface NewRow {
    rowKey: string;
    section: string;
    docType: string;
    supplierGstin: string;
    supplierName: string | null;
    docNumber: string;
    docNumberKey: string;
    docDate: string;
    originalDocNumber: string | null;
    originalDocDate: string | null;
    placeOfSupply: string | null;
    reverseCharge: boolean;
    itcAvailable: boolean;
    itcUnavailableReason: string | null;
    invoiceType: string | null;
    invoiceValue: string;
    taxable: string;
    igst: string;
    cgst: string;
    sgst: string;
    cess: string;
    supplierPeriod: string | null;
    supplierFilingDate: string | null;
}
/** Inserts rows in batches (one multi-row INSERT per 500). */
export declare function insertRows(client: PoolClient, companyId: string, uploadId: string, rows: NewRow[]): Promise<void>;
export declare function markDiscarded(client: PoolClient, companyId: string, id: string, userId: string): Promise<void>;
/** The most recent earlier ready, undiscarded upload of the month (the one a discard re-activates). */
export declare function findPreviousReady(client: PoolClient, companyId: string, period: string, before: string, excludeId: string): Promise<string | null>;
export declare function activate(client: PoolClient, companyId: string, id: string): Promise<void>;
/** Uploads that were pointed at `supersededId` now have no successor. */
export declare function clearSupersededBy(client: PoolClient, companyId: string, supersededId: string): Promise<void>;
export interface RowRecord {
    id: string;
    rowKey: string;
    section: 'b2b' | 'b2ba' | 'cdnr' | 'cdnra';
    docType: 'invoice' | 'credit_note' | 'debit_note';
    supplierGstin: string;
    supplierName: string | null;
    docNumber: string;
    docDate: string;
    originalDocNumber: string | null;
    placeOfSupply: string | null;
    reverseCharge: boolean;
    itcAvailable: boolean;
    itcUnavailableReason: string | null;
    invoiceValue: string;
    taxable: string;
    igst: string;
    cgst: string;
    sgst: string;
    cess: string;
    supplierPeriod: string | null;
    supplierFilingDate: string | null;
}
export declare function listRows(client: PoolClient, companyId: string, uploadId: string, q: Gst2bRowListQuery): Promise<{
    rows: RowRecord[];
    total: number;
}>;
/** D4 sweep, platform scope: ids only. Queued, or processing for longer than `staleMinutes`. */
export declare function listPending(client: PoolClient, staleMinutes: number): Promise<Array<{
    id: string;
    companyId: string;
    attempts: number;
}>>;
