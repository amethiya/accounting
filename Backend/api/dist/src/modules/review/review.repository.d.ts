import type { PoolClient } from 'pg';
import type { ReviewHead, ReviewItemRow } from './review.types.js';
/**
 * T-1001 — SQL only; no business rules (HANDOFF §3.1). Every statement is
 * scoped by `company_id` (HANDOFF §9.8) on top of RLS. Only the `review`
 * module touches these tables.
 */
export interface ItemDbRow {
    id: string;
    company_id: string;
    document_type: string;
    document_id: string;
    module: string;
    state: ReviewItemRow['state'];
    version: number;
    policy: ReviewItemRow['policy'];
    policy_source: ReviewItemRow['policySource'];
    route: ReviewItemRow['route'];
    ca_firm_id: string | null;
    route_fallback: boolean;
    submission_count: number;
    created_by: string;
    submitted_by: string | null;
    submitted_at: Date | null;
    review_started_at: Date | null;
    review_started_by: string | null;
    decided_by: string | null;
    decided_at: Date | null;
    state_changed_at: Date;
    description: string | null;
    counterparty_name: string | null;
    document_date: string;
    amount: string;
    document_number: string | null;
    voucher_id: string | null;
    voucher_number: string | null;
    warning_codes: string[];
    comment_count: number;
    internal_comment_count: number;
}
export declare const ITEM_COLUMNS = "id, company_id, document_type, document_id, module, state, version, policy, policy_source, route, ca_firm_id,\n  route_fallback, submission_count, created_by, submitted_by, submitted_at, review_started_at, review_started_by, decided_by,\n  decided_at, state_changed_at, description, counterparty_name, document_date::text AS document_date, amount::text AS amount,\n  document_number, voucher_id, voucher_number, warning_codes, comment_count, internal_comment_count";
export declare function toItem(r: ItemDbRow): ReviewItemRow;
/** D11: the first lock in the order. Serialises two first submits of one document (no item row yet). */
export declare function lockDocument(client: PoolClient, companyId: string, documentType: string, documentId: string): Promise<void>;
export declare function findById(client: PoolClient, companyId: string, id: string, lock?: boolean): Promise<ReviewItemRow | null>;
export declare function findByDocument(client: PoolClient, companyId: string, documentType: string, documentId: string, lock?: boolean): Promise<ReviewItemRow | null>;
/** One batched lookup for a page of documents (no N+1). Returns only documents that have an item. */
export declare function findHeads(client: PoolClient, companyId: string, documentType: string, documentIds: string[]): Promise<Map<string, ReviewHead>>;
/** T-1302: the ids of a type's documents whose review item is in `state` (a list filter for the owning module). */
export declare function findDocumentIdsByState(client: PoolClient, companyId: string, documentType: string, state: string): Promise<string[]>;
export interface InsertItemInput {
    companyId: string;
    documentType: string;
    documentId: string;
    module: string;
    policy: ReviewItemRow['policy'];
    policySource: ReviewItemRow['policySource'];
    route: ReviewItemRow['route'];
    caFirmId: string | null;
    routeFallback: boolean;
    createdBy: string;
    submittedBy: string;
    description: string | null;
    counterpartyName: string | null;
    documentDate: string;
    amount: string;
    documentNumber: string | null;
    warningCodes: string[];
}
export declare function insertItem(client: PoolClient, i: InsertItemInput): Promise<ReviewItemRow>;
/** A resubmit (from draft or returned): re-captures routing, clears review and decision, refreshes the summary. */
export declare function resubmitItem(client: PoolClient, companyId: string, id: string, i: InsertItemInput): Promise<ReviewItemRow>;
export interface ItemPatch {
    state?: ReviewItemRow['state'];
    bumpVersion?: boolean;
    /** Sets `review_started_*` when it is still null. */
    startReviewBy?: string;
    decidedBy?: string | null;
    decide?: boolean;
    voucherId?: string | null;
    voucherNumber?: string | null;
    documentNumber?: string | null;
    description?: string | null;
    counterpartyName?: string | null;
    documentDate?: string;
    amount?: string;
    warningCodes?: string[];
    addSharedComment?: boolean;
}
/** One UPDATE for a transition or an edit. Always bumps `updated_at`; `state_changed_at` moves with the state. */
export declare function patchItem(client: PoolClient, companyId: string, id: string, p: ItemPatch): Promise<ReviewItemRow>;
export declare function nextSeq(client: PoolClient, companyId: string, itemId: string): Promise<number>;
export interface InsertEventInput {
    companyId: string;
    itemId: string;
    kind: string;
    fromState: string | null;
    toState: string;
    itemVersion: number;
    actorId: string;
    actorViaType: string;
    actorViaId: string | null;
    commentId?: string | null;
    snapshot?: unknown;
    beforeSnapshot?: unknown;
    details?: Record<string, unknown>;
}
export declare function insertEvent(client: PoolClient, e: InsertEventInput): Promise<void>;
export declare function insertComment(client: PoolClient, c: {
    companyId: string;
    itemId: string;
    kind: 'comment' | 'rejection';
    body: string;
    authorId: string;
    viaType: string;
    viaId: string | null;
}): Promise<string>;
export interface ItemListFilter {
    modules: string[];
    /** T-1605 D6: document types readable as the caller's own (created or submitted by `ownUserId`), besides `modules`. */
    ownTypes?: string[];
    ownUserId?: string;
    states?: string[];
    documentTypes?: string[];
    submittedBy?: string;
    createdBy?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    /** `awaiting=me`: SQL form of "canApprove would be true" for a submitted item. */
    awaiting?: {
        userId: string;
        approveModules: string[];
        viaType: 'company' | 'ca_firm';
        viaId: string | null;
        managingFirmId: string | null;
    };
}
export type ItemSortColumn = 'submitted_at' | 'document_date' | 'amount' | 'state_changed_at';
export declare function listItems(client: PoolClient, companyId: string, filter: ItemListFilter, sort: {
    column: ItemSortColumn;
    dir: 'asc' | 'desc';
}, page: number, pageSize: number): Promise<{
    rows: ReviewItemRow[];
    total: number;
}>;
export interface ActorVia {
    itemId: string;
    seq: number;
    kind: string;
    actorId: string;
    viaType: string;
    viaId: string | null;
}
/** The acting identity of the transitions that name a person on an item (no snapshots). */
export declare function listActorEvents(client: PoolClient, companyId: string, itemIds: string[]): Promise<ActorVia[]>;
export interface EventRow {
    seq: number;
    kind: string;
    fromState: string | null;
    toState: string;
    itemVersion: number;
    actorId: string;
    viaType: string;
    viaId: string | null;
    at: string;
    commentId: string | null;
    details: Record<string, unknown>;
    hasSnapshot: boolean;
}
/** The timeline without snapshots (D8). */
export declare function listEvents(client: PoolClient, companyId: string, itemId: string): Promise<EventRow[]>;
export declare function findEventSnapshots(client: PoolClient, companyId: string, itemId: string, seq: number): Promise<{
    snapshot: unknown;
    beforeSnapshot: unknown;
} | null>;
/** The newest `submitted` snapshots of an item, newest first (for the "since last submission" diff). */
export declare function listSubmittedSnapshots(client: PoolClient, companyId: string, itemId: string, limit: number): Promise<unknown[]>;
/** The newest snapshot of any kind, for an item whose document is gone (discarded draft). */
export declare function findLatestSnapshot(client: PoolClient, companyId: string, itemId: string): Promise<unknown | null>;
export interface CommentRow {
    id: string;
    parentId: string | null;
    kind: 'comment' | 'rejection';
    visibility: 'shared' | 'internal';
    body: string;
    authorId: string;
    viaType: string;
    viaId: string | null;
    at: string;
}
/** Oldest first. `includeInternal` is decided by the service, never by the client. */
export declare function listComments(client: PoolClient, companyId: string, itemId: string, includeInternal: boolean): Promise<CommentRow[]>;
export declare function findComment(client: PoolClient, companyId: string, itemId: string, id: string): Promise<CommentRow | null>;
export declare function insertUserComment(client: PoolClient, c: {
    companyId: string;
    itemId: string;
    parentId: string | null;
    visibility: 'shared' | 'internal';
    body: string;
    authorId: string;
    viaType: string;
    viaId: string | null;
}): Promise<CommentRow>;
/** Comments are not content: counters move, version and state do not. */
export declare function bumpCommentCount(client: PoolClient, companyId: string, itemId: string, visibility: 'shared' | 'internal'): Promise<void>;
export interface BulkProbeRow {
    id: string;
    documentType: string;
    documentId: string;
    amount: string;
}
/** The listed items that exist in this company, in ascending id order (the lock order, T-1001 D11). */
export declare function findBulkProbes(client: PoolClient, companyId: string, ids: string[]): Promise<BulkProbeRow[]>;
export interface BulkRunRow {
    id: string;
    requestHash: string;
    createdBy: string;
    result: unknown;
}
export declare function findBulkRunByKey(client: PoolClient, companyId: string, key: string): Promise<BulkRunRow | null>;
export declare function insertBulkRun(client: PoolClient, i: {
    companyId: string;
    key: string;
    requestHash: string;
    itemCount: number;
    approvedCount: number;
    result: unknown;
    createdBy: string;
}): Promise<string>;
/** The items of `filter` that have at least one reviewer edit (batch lookup, never per row). */
export declare function findReviewerEdited(client: PoolClient, companyId: string, itemIds: string[]): Promise<Set<string>>;
export interface SubmissionCounts {
    returned: number;
    waiting: number;
    postedLast30: number;
}
/** Counts of the filtered items by the three home buckets. `filter` is the visibility and `submittedBy` filter. */
export declare function countSubmissions(client: PoolClient, companyId: string, filter: ItemListFilter): Promise<SubmissionCounts>;
/** The newest shared rejection comment of each item (the returned note). */
export declare function latestRejectionNotes(client: PoolClient, companyId: string, itemIds: string[]): Promise<Map<string, string>>;
export interface SharedEventRow {
    kind: string;
    at: string;
    actorId: string;
    viaType: string;
    viaId: string | null;
    itemId: string;
    documentType: string;
    documentId: string;
    label: string;
}
/**
 * Review events of kinds returned, approved, reviewer_edited and voided in the last `days` days, newest first, on items
 * the `filter` admits (module view or own). `otherSide` keeps only events acted from the other side of the viewer:
 * a client viewer sees events acted via a firm, a practice viewer sees events acted via the company.
 */
export declare function recentSharedEvents(client: PoolClient, companyId: string, filter: ItemListFilter, viewerSide: 'client' | 'practice', days: number, limit: number): Promise<SharedEventRow[]>;
