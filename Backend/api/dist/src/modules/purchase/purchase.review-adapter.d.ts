import { type PurchaseDocType, type ReviewSnapshot } from '@books/shared';
import * as repo from './purchase.documents.repository.js';
import type { PurchaseTypeSpec } from './purchase.types.js';
import { type ReviewAdapter, type ReviewCtx } from '../review/review.service.js';
/**
 * T-1403 D1-D5: the review adapter FACTORY for purchase documents. `makePurchaseReviewAdapter(type, spec, ops)`
 * builds a T-1001 `ReviewAdapter` for any purchase `doc_type`; T-1404 and T-1405 register their types through
 * `registerPurchaseReviewType`. This ticket registers `purchase_bill` with `numbering: 'on_approve'`
 * (Q-PUR-01 A): the internal number is allocated by the posting path inside the approval transaction.
 *
 * The document is the purchase document itself (`documentId` = its id, `documentVersion` = its `version`).
 */
export interface PurchaseReviewOps {
    /** `on_approve` for a bill (numbered by `post`); `on_submit` for orders and debit notes (T-1404, T-1405). */
    numbering: 'on_approve' | 'on_submit';
    /** The type's posting path. Runs in the engine's transaction; the direct-post gate lives in the controller. */
    post(ctx: ReviewCtx, id: string, body: {
        expectedVersion: number;
    }): Promise<unknown>;
    /** Type-specific snapshot additions on top of the common ones. */
    snapshotExtension?(ctx: ReviewCtx, header: repo.HeaderRow, lines: repo.LineRow[]): Promise<PurchaseSnapshotExtension>;
}
type SnapshotField = ReviewSnapshot['fields'][number];
type SnapshotColumn = ReviewSnapshot['tables'][number]['columns'][number];
type SnapshotCell = ReviewSnapshot['tables'][number]['rows'][number]['cells'][string];
export interface PurchaseSnapshotExtension {
    omitFields?: string[];
    fields?: SnapshotField[];
    columns?: SnapshotColumn[];
    cells?: Map<number, Record<string, SnapshotCell>>;
}
/** D1: one adapter factory for every purchase type. */
export declare function makePurchaseReviewAdapter(type: PurchaseDocType, spec: PurchaseTypeSpec, ops: PurchaseReviewOps): ReviewAdapter;
/** Builds, registers with the engine and remembers the adapter of one purchase type. T-1404 and T-1405 call it for theirs. */
export declare function registerPurchaseReviewType(type: PurchaseDocType, spec: PurchaseTypeSpec, ops: PurchaseReviewOps): ReviewAdapter;
/** The registered adapter of a purchase type, or undefined when the type is not under review yet. */
export declare function purchaseReviewAdapterOf(type: string): ReviewAdapter | undefined;
export declare const purchaseBillAdapter: ReviewAdapter;
export {};
