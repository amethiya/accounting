import type { ColumnMapping, StatementMappingOrigin, StatementMappingSourceKind } from '@books/shared';
/** Who is acting — the shape every audit call takes (mirrors masters' `Actor`, copied not imported). */
export interface Actor {
    userId?: string;
    ip?: string;
    requestId?: string;
}
/** `entityType` on every audit row this module writes. */
export declare const STATEMENT_UPLOAD_ENTITY = "statement_upload";
/** File types the API accepts. `image` exists in the enum but is never uploadable. */
export type UploadableFileType = 'pdf' | 'xlsx' | 'xls' | 'csv';
/**
 * BullMQ job payload for `parse-statement` (T-0402 *Worker*). The job id is
 * `upload:<uploadId>:<retryRound>`.
 */
export interface ParseStatementJobData {
    uploadId: string;
    companyId: string;
    /** The user who uploaded or retried; the actor for audit and the RLS session. */
    uploadedBy: string;
    /** Storage key relative to FILE_STORAGE_ROOT. */
    fileKey: string;
    fileType: UploadableFileType;
    /** Spreadsheets/CSV: a user-submitted mapping (M2-D18). Remembered mappings are looked up by the worker. */
    columnMapping?: ColumnMapping;
    mappingOrigin?: Exclude<StatementMappingOrigin, 'auto'>;
    /** First 4 characters of the bank account's IFSC. */
    bankHint: string | null;
    /** M2-D11 — PDF only; carried only here, never logged, never persisted. */
    password?: string;
}
/** The worker cannot see the upload yet (the request transaction commits after the response, open question #31). Retryable. */
export declare class UploadNotVisibleError extends Error {
    constructor(uploadId: string);
}
/** xlsx and xls share one remembered mapping ("spreadsheet"); csv has its own; a PDF has none (M2-D18). */
export declare function sourceKindFor(fileType: string): StatementMappingSourceKind | null;
