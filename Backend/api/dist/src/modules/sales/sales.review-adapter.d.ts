import { type ReviewSnapshot, type SalesDocType } from '@books/shared';
import * as repo from './sales.documents.repository.js';
import type { SalesTypeSpec } from './sales.types.js';
import { type ReviewAdapter, type ReviewCtx } from '../review/review.service.js';
/**
 * T-1303 D1-D5: the review adapter FACTORY for sales documents. `makeSalesReviewAdapter(type, spec, ops)`
 * builds a T-1001 `ReviewAdapter` for any sales `doc_type`; T-1304 and T-1305 register their types
 * through `registerSalesReviewType` with their own `post`. This ticket registers `sales_invoice` only.
 *
 * The document is the sales document itself (`documentId` = its id, `documentVersion` = its `version`).
 * It is numbered ON SUBMIT (Q-REV-03 A): the number is handed out before review and survives a
 * return or a withdraw. Approval posts the voucher and the stock through the type's `post`, inside
 * the engine's transaction (the single posting path, T-1001 D8). The direct-post gate lives in the
 * controller, so the engine's authority check is the only gate on this path.
 */
export interface SalesReviewOps {
    /** The type's posting path (T-1302 `post`): voucher, stock, status. Runs in the engine's transaction. */
    post(ctx: ReviewCtx, id: string, body: {
        expectedVersion: number;
    }): Promise<unknown>;
    /** T-1305: validate in this mode (default `draft`). Credit notes use `post`, so an over-credit blocks a submit. */
    validateMode?: 'draft' | 'post';
    /** T-1305: runs before the validation, in the same transaction (a credit note locks its invoice here). */
    beforeValidate?(ctx: ReviewCtx, header: repo.HeaderRow, lines: repo.LineRow[]): Promise<void>;
    /** T-1305: type-specific snapshot additions (fields, line columns and cells), on top of the common ones. */
    snapshotExtension?(ctx: ReviewCtx, header: repo.HeaderRow, lines: repo.LineRow[]): Promise<SalesSnapshotExtension>;
}
type SnapshotField = ReviewSnapshot['fields'][number];
type SnapshotColumn = ReviewSnapshot['tables'][number]['columns'][number];
type SnapshotCell = ReviewSnapshot['tables'][number]['rows'][number]['cells'][string];
export interface SalesSnapshotExtension {
    /** Common field keys that do not apply to the type. */
    omitFields?: string[];
    fields?: SnapshotField[];
    /** Appended to the lines table. */
    columns?: SnapshotColumn[];
    /** Extra cells per line number. */
    cells?: Map<number, Record<string, SnapshotCell>>;
}
/** D1: one adapter factory for every sales type. */
export declare function makeSalesReviewAdapter(type: SalesDocType, spec: SalesTypeSpec, ops: SalesReviewOps): ReviewAdapter;
/** Builds, registers with the engine and remembers the adapter of one sales type. T-1304 and T-1305 call it for theirs. */
export declare function registerSalesReviewType(type: SalesDocType, spec: SalesTypeSpec, ops: SalesReviewOps): ReviewAdapter;
/** The registered adapter of a sales type, or undefined when the type is not under review yet. */
export declare function salesReviewAdapterOf(type: string): ReviewAdapter | undefined;
export declare const salesInvoiceAdapter: ReviewAdapter;
export {};
