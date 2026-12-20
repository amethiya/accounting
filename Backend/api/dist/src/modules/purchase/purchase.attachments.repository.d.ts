import type { PoolClient } from 'pg';
/**
 * T-1406 data access for `purchase_attachments`: plain SQL through the caller's client, every
 * statement filtering `company_id` on top of forced RLS (HANDOFF section 9.8). No business logic.
 * The read used by the document detail lives in `purchase.documents.repository.ts`.
 */
export interface AttachmentFull {
    id: string;
    documentId: string;
    storageKey: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    uploadedBy: string;
    createdAt: string;
}
export declare function countLive(client: PoolClient, companyId: string, documentId: string): Promise<number>;
export declare function findLiveBySha(client: PoolClient, companyId: string, documentId: string, sha256: string): Promise<boolean>;
export declare function findLive(client: PoolClient, companyId: string, documentId: string, id: string, forUpdate?: boolean): Promise<AttachmentFull | null>;
export declare function insert(client: PoolClient, companyId: string, v: {
    id: string;
    documentId: string;
    storageKey: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    uploadedBy: string;
}): Promise<AttachmentFull>;
/** Soft delete: the only change the table's guard allows. The file stays on disk. */
export declare function softDelete(client: PoolClient, companyId: string, id: string, userId: string): Promise<void>;
