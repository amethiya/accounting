import type { ColumnMapping, ColumnMappingDetails, StatementBalanceCheck, StatementMappingOrigin, StatementMappingSourceKind, StatementUploadStatus, StatementWarning } from '@books/shared';
import type { PoolClient } from 'pg';
import type { UploadableFileType } from './statement.types.js';
/**
 * Data access for `statement_uploads` and `statement_column_mappings`
 * (T-0402). Data access only — every rule lives in the services. Every query
 * carries an explicit `company_id = $N`; RLS is the second layer, not the
 * only one (HANDOFF §9.8).
 *
 * `bankAccountName` / `uploadedByName` come from read-only display joins to
 * `bank_accounts` and `users` — a SQL join for a label, not a cross-module
 * repository import and not a masters business rule.
 */
export interface UploadRow {
    id: string;
    companyId: string;
    bankAccountId: string;
    bankAccountName: string;
    fileKey: string;
    originalFilename: string;
    fileSizeBytes: number;
    fileSha256: string;
    fileType: UploadableFileType | 'image';
    status: StatementUploadStatus;
    failureCode: string | null;
    failureMessage: string | null;
    attempts: number;
    retryRound: number;
    parserUsed: string | null;
    bankDetected: string | null;
    accountNumberDetected: string | null;
    pageCount: number | null;
    periodFrom: string | null;
    periodTo: string | null;
    openingBalance: string | null;
    closingBalance: string | null;
    warnings: StatementWarning[];
    balanceCheck: StatementBalanceCheck | null;
    rowCount: number;
    balanceMismatchCount: number;
    lowConfidenceCount: number;
    duplicateCount: number;
    assignedCount: number;
    unassignedCount: number;
    uploadedById: string;
    uploadedByName: string;
    createdAt: string;
    parsedAt: string | null;
    discardedAt: string | null;
    mappingRequest: ColumnMappingDetails | null;
    columnMapping: ColumnMapping | null;
    columnMappingOrigin: StatementMappingOrigin | null;
}
export declare function findUploadById(client: PoolClient, companyId: string, id: string): Promise<UploadRow | null>;
/** Locks the upload row for the rest of the transaction. Returns the status and retry round only. */
export declare function lockUpload(client: PoolClient, companyId: string, id: string): Promise<{
    id: string;
    status: StatementUploadStatus;
    retryRound: number;
    bankAccountId: string;
    fileType: UploadableFileType | 'image';
    uploadedBy: string;
} | null>;
export interface ListUploadsFilter {
    companyId: string;
    status: StatementUploadStatus | 'active';
    bankAccountId?: string;
    search?: string;
    page: number;
    pageSize: number;
    sortColumn: 'created_at' | 'period_from';
    sortDir: 'asc' | 'desc';
}
export declare function listUploads(client: PoolClient, filter: ListUploadsFilter): Promise<{
    rows: UploadRow[];
    total: number;
}>;
export interface InsertUploadInput {
    id: string;
    companyId: string;
    bankAccountId: string;
    fileKey: string;
    originalFilename: string;
    fileSizeBytes: number;
    fileSha256: string;
    fileType: UploadableFileType;
    uploadedBy: string;
}
export declare function insertUpload(client: PoolClient, input: InsertUploadInput): Promise<void>;
/** The non-discarded upload of this exact file for this bank account, if any (M2-D10a). */
export declare function findLiveUploadBySha(client: PoolClient, companyId: string, bankAccountId: string, sha256: string): Promise<{
    id: string;
    createdAt: string;
} | null>;
/** Back to `queued` for a retry or a submitted mapping: bumps the round, clears the failure. Returns the new round. */
export declare function requeueUpload(client: PoolClient, companyId: string, id: string): Promise<number>;
export declare function setUserColumnMapping(client: PoolClient, companyId: string, id: string, mapping: ColumnMapping): Promise<void>;
export declare function markDiscarded(client: PoolClient, companyId: string, id: string, userId: string): Promise<void>;
export declare function markProcessing(client: PoolClient, companyId: string, id: string): Promise<void>;
export declare function markFailed(client: PoolClient, companyId: string, id: string, failureCode: string, failureMessage: string): Promise<number | null>;
export declare function markNeedsMapping(client: PoolClient, companyId: string, id: string, failureCode: string, failureMessage: string, mappingRequest: ColumnMappingDetails | null): Promise<boolean>;
export interface ParsedUploadUpdate {
    parserUsed: string;
    bankDetected: string | null;
    accountNumberDetected: string | null;
    pageCount: number;
    periodFrom: string | null;
    periodTo: string | null;
    openingBalance: string | null;
    closingBalance: string | null;
    warnings: StatementWarning[];
    balanceCheck: StatementBalanceCheck;
    rowCount: number;
    balanceMismatchCount: number;
    lowConfidenceCount: number;
    duplicateCount: number;
    columnMapping: ColumnMapping | null;
    columnMappingOrigin: StatementMappingOrigin | null;
}
export declare function markParsed(client: PoolClient, companyId: string, id: string, update: ParsedUploadUpdate): Promise<void>;
export interface StoredMappingRow {
    id: string;
    /** Raw JSON as stored — the service validates it with the shared Zod schema on read. */
    mapping: unknown;
}
export declare function findColumnMapping(client: PoolClient, companyId: string, bankAccountId: string, sourceKind: StatementMappingSourceKind): Promise<StoredMappingRow | null>;
export declare function upsertColumnMapping(client: PoolClient, input: {
    companyId: string;
    bankAccountId: string;
    sourceKind: StatementMappingSourceKind;
    mapping: ColumnMapping;
    userId: string;
}): Promise<void>;
export declare function touchColumnMappingUsed(client: PoolClient, companyId: string, mappingId: string): Promise<void>;
/** Live upload counts by lifecycle state, optionally narrowed to one bank account (summary). */
export declare function uploadStateCounts(client: PoolClient, companyId: string, bankAccountId: string | undefined): Promise<{
    inFlight: number;
    failed: number;
    needingMapping: number;
}>;
