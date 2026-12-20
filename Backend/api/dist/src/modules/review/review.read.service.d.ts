import { type ClientHomeSubmissions, type ReviewActor, type ReviewCapabilities, type ReviewEventSnapshotsView, type ReviewEventView, type ReviewItemDetailView, type ReviewItemListQuery, type ReviewItemSummaryView, type ReviewStatusView } from '@books/shared';
import type { Paginated } from '@books/shared';
import type { ReviewAdapter, ReviewCtx, ReviewItemRow } from './review.types.js';
export type Managing = {
    caFirmId: string;
    caFirmName: string;
} | null;
/** Review reads are for the company and its firm only (T-1001 D5; partner and platform admissions are not reviewers). */
export declare function assertReviewSide(ctx: ReviewCtx): void;
/** The permission modules whose `.view` (or other action) the caller holds, over the reviewable document types. */
export declare function modulesWith(ctx: ReviewCtx, action: 'view' | 'approve'): string[];
/** D1: an item of a module the caller cannot view does not exist for them. */
export declare function loadVisibleItem(ctx: ReviewCtx, itemId: string): Promise<ReviewItemRow>;
export declare const sawInternal: (ctx: Pick<ReviewCtx, "via">) => boolean;
interface ActorRef {
    userId: string;
    viaType: string;
    viaId: string | null;
}
/**
 * D2 — Q-REV-06 A. A viewer admitted via the company sees an actor who acted
 * via a CA firm as the firm, never the person; a viewer admitted via a firm
 * sees persons. Company actors are always persons.
 */
export declare function shapeActors(ctx: ReviewCtx, refs: ActorRef[]): Promise<(r: ActorRef) => ReviewActor>;
export declare function capabilitiesOf(ctx: ReviewCtx, item: ReviewItemRow | null, adapter: Pick<ReviewAdapter, 'module' | 'numbering' | 'ownerKeys'>, managing: Managing, directPostAllowed: boolean, documentEditable: boolean, ownDocument?: boolean): ReviewCapabilities;
export declare function listItems(ctx: ReviewCtx, q: ReviewItemListQuery): Promise<Paginated<ReviewItemSummaryView>>;
export declare function getItem(ctx: ReviewCtx, itemId: string): Promise<ReviewItemDetailView>;
export declare function listEvents(ctx: ReviewCtx, itemId: string): Promise<ReviewEventView[]>;
export declare function getEventSnapshots(ctx: ReviewCtx, itemId: string, seq: number): Promise<ReviewEventSnapshotsView>;
/** D6 — the voucher page asks this for a document that may never have been submitted. */
export declare function getStatus(ctx: ReviewCtx, documentType: string, documentId: string): Promise<ReviewStatusView>;
/** Whether the caller can author any reviewable document (own `.create`, or an adapter's own-document create key). */
export declare function canSubmitAny(ctx: ReviewCtx): boolean;
/**
 * T-1804 D3: the caller's own submissions through the same visibility filter as `GET /review/items?mine=submitted`,
 * so the counts match that list. `note` is the latest shared rejection comment, never an internal one.
 */
export declare function submissionsSummary(ctx: ReviewCtx): Promise<ClientHomeSubmissions>;
export interface SharedReviewActivity {
    at: string;
    event: 'returned' | 'approved' | 'reviewer_edited' | 'voided';
    actor: ReviewActor;
    itemId: string;
    documentId: string;
    documentType: string;
    label: string;
}
/** T-1804 D4: review events from the other side of the viewer, on items the caller may see, shaped for the viewer. */
export declare function recentSharedEvents(ctx: ReviewCtx, viewerSide: 'client' | 'practice', days: number, limit: number): Promise<SharedReviewActivity[]>;
export {};
