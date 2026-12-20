import type { PoolClient } from 'pg';
/**
 * T-1802 - SQL for `client_request_files`; no business rules (HANDOFF section 3.1). Every statement filters
 * `company_id` (HANDOFF rule 8) on top of forced RLS. A file inherits the visibility of its message.
 */
export interface FileRow {
    id: string;
    requestId: string;
    messageId: string;
    storageKey: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    uploadedBy: string;
    createdAt: string;
    deletedAt: string | null;
    /** Of the message the file belongs to. */
    visibility: 'shared' | 'internal';
    viaType: string;
    viaId: string | null;
}
/** Live and removed files of a request, oldest first; internal-message files only when `includeInternal`. */
export declare function listForRequest(client: PoolClient, companyId: string, requestId: string, includeInternal: boolean): Promise<FileRow[]>;
export declare function findById(client: PoolClient, companyId: string, requestId: string, id: string, forUpdate?: boolean): Promise<FileRow | null>;
/** Live files on the request, both visibilities (the 25-file limit counts them all). */
export declare function countLive(client: PoolClient, companyId: string, requestId: string): Promise<number>;
export declare function findLiveBySha(client: PoolClient, companyId: string, requestId: string, sha256: string): Promise<{
    fileName: string;
    createdAt: string;
} | null>;
export interface NewFile {
    id: string;
    companyId: string;
    requestId: string;
    messageId: string;
    storageKey: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    uploadedBy: string;
}
export declare function insert(client: PoolClient, f: NewFile): Promise<void>;
/** Soft delete; the bytes stay on disk (Q-CP-02 A). */
export declare function softDelete(client: PoolClient, companyId: string, id: string, userId: string): Promise<void>;
/** Hours since upload, computed by the database clock. */
export declare function ageHours(client: PoolClient, companyId: string, id: string): Promise<number>;
