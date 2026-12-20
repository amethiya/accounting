import type { Gst2bRowView, ItcDecisionAction, ItcDocumentType, ItcIgnoreReason } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1906 - SQL for the ITC match: reads of the active 2B upload and its rows (T-1905 tables, same module) and the
 * `gst_itc_decisions` table. Every statement carries an explicit `company_id` (HANDOFF 9.8) on top of forced RLS.
 * No business logic.
 */
export interface ActiveUpload {
    id: string;
    period: string;
    fileName: string;
    uploadedAt: string;
}
export declare function findActiveUpload(client: PoolClient, companyId: string, period: string): Promise<ActiveUpload | null>;
/** Active uploads of the months `from`..`to` (inclusive, `YYYY-MM`), oldest first. */
export declare function listActiveUploads(client: PoolClient, companyId: string, from: string, to: string): Promise<ActiveUpload[]>;
export interface PortalRowRecord extends Gst2bRowView {
    docNumberKey: string;
}
/** Every row of one upload (an upload holds at most a few thousand). */
export declare function listUploadRows(client: PoolClient, companyId: string, uploadId: string): Promise<PortalRowRecord[]>;
/** The period of the newest active upload that holds this row key, or null. */
export declare function findRowPeriod(client: PoolClient, companyId: string, rowKey: string): Promise<string | null>;
export interface DecisionRecord {
    rowKey: string;
    action: ItcDecisionAction;
    documentType: ItcDocumentType | null;
    documentId: string | null;
    reason: ItcIgnoreReason | null;
    note: string | null;
    decidedBy: string;
    decidedByName: string;
    decidedAt: string;
    /** True while the row key still exists in an active upload. */
    live: boolean;
}
export declare function listDecisions(client: PoolClient, companyId: string): Promise<DecisionRecord[]>;
export declare function findDecision(client: PoolClient, companyId: string, rowKey: string): Promise<DecisionRecord | null>;
export declare function findDecisionByDocument(client: PoolClient, companyId: string, documentType: ItcDocumentType, documentId: string): Promise<DecisionRecord | null>;
export declare function upsertDecision(client: PoolClient, companyId: string, v: {
    rowKey: string;
    action: ItcDecisionAction;
    documentType: ItcDocumentType | null;
    documentId: string | null;
    reason: ItcIgnoreReason | null;
    note: string | null;
    userId: string;
}): Promise<void>;
export declare function deleteDecision(client: PoolClient, companyId: string, rowKey: string): Promise<boolean>;
