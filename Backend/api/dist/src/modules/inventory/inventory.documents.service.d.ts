import { type FieldIssue, type InventoryDocType, type StockWarning } from '@books/shared';
import * as docRepo from './inventory.documents.repository.js';
import type { InventoryCtx, MovementLineInput } from './inventory.types.js';
import { AppError } from '../../common/errors.js';
/**
 * T-1204: the shared core of stock transfers and stock adjustments (D1, D2, D4, D6).
 * `postDocument` and `voidDocument` are the ONLY callers of `recordMovements` /
 * `voidMovements` for these two source types; the per-type services (create, edit,
 * discard) never touch the stock ledger. T-1205's review adapters call `postDocument`
 * on approval. Everything runs in the caller's transaction; permission and review
 * decisions are taken by the controller.
 */
export declare const MAX_LINES = 500;
export interface TransferDoc {
    type: 'stock_transfer';
    date: string;
    narration: string | null;
    fromGodownId: string;
    toGodownId: string;
    lines: Array<{
        id?: string;
        itemId: string;
        quantity: string;
        narration: string | null;
    }>;
}
export interface AdjustmentDoc {
    type: 'stock_adjustment';
    date: string;
    narration: string | null;
    lines: Array<{
        id?: string;
        itemId: string;
        godownId: string;
        direction: 'in' | 'out';
        quantity: string;
        unitCost: string | null;
        reason: docRepo.AdjustmentLineRow['reason'];
        narration: string | null;
    }>;
}
export type StockDoc = TransferDoc | AdjustmentDoc;
export declare const AUDIT_BY_TYPE: {
    readonly stock_transfer: {
        readonly created: "inventory.stock_transfer.created";
        readonly updated: "inventory.stock_transfer.updated";
        readonly posted: "inventory.stock_transfer.posted";
        readonly discarded: "inventory.stock_transfer.discarded";
        readonly voided: "inventory.stock_transfer.voided";
    };
    readonly stock_adjustment: {
        readonly created: "inventory.stock_adjustment.created";
        readonly updated: "inventory.stock_adjustment.updated";
        readonly posted: "inventory.stock_adjustment.posted";
        readonly discarded: "inventory.stock_adjustment.discarded";
        readonly voided: "inventory.stock_adjustment.voided";
    };
};
export type AuditStep = keyof (typeof AUDIT_BY_TYPE)['stock_transfer'];
export declare function audit(ctx: InventoryCtx, type: InventoryDocType, step: AuditStep, id: string, summary: Record<string, unknown>): Promise<void>;
export declare function loadDoc(ctx: InventoryCtx, header: docRepo.HeaderRow): Promise<StockDoc>;
/**
 * Locks the header `FOR UPDATE` and checks the state and the version (D2). The
 * state is checked first, so a stale write to a final document says "final", not "stale".
 */
export declare function lockHeader(ctx: InventoryCtx, type: InventoryDocType, id: string, expect: {
    status: docRepo.HeaderRow['status'];
    expectedVersion: number;
    action: string;
}): Promise<docRepo.HeaderRow>;
declare function lineIssue(index: number, field: string, code: FieldIssue['code']): AppError;
/** Maps a document to the ledger movements it writes (D3). Transfers: out of `from`, into `to`, no cost. */
export declare function toMovementLines(doc: StockDoc): MovementLineInput[];
/**
 * D4: the one validation every caller shares (create, edit, post, T-1205's `validate`).
 * Read-only. Blocking problems throw; the returned warnings never block.
 */
export declare function validateDocument(ctx: InventoryCtx, doc: StockDoc, docId?: string): Promise<{
    warnings: StockWarning[];
}>;
/** Warnings shown on a draft's detail view: validation problems are not this view's business, so they yield none. */
export declare function draftWarnings(ctx: InventoryCtx, header: docRepo.HeaderRow, doc: StockDoc): Promise<StockWarning[]>;
export interface PostOptions {
    expectedVersion: number;
    /** The approver under review; defaults to the poster. */
    approvedBy?: string;
}
/**
 * D2: the single posting entry point (the route and, later, T-1205's `onApproved`).
 * The caller has passed the permission and review gates. A failure anywhere rolls
 * the request's transaction back, number allocation included (gapless, T-0801 D14).
 */
export declare function postDocument(ctx: InventoryCtx, type: InventoryDocType, id: string, opts: PostOptions): Promise<{
    warnings: StockWarning[];
}>;
export declare function voidDocument(ctx: InventoryCtx, type: InventoryDocType, id: string, opts: {
    expectedVersion: number;
    reason: string;
}): Promise<{
    warnings: StockWarning[];
}>;
export declare function discardDocument(ctx: InventoryCtx, type: InventoryDocType, id: string, expectedVersion: number): Promise<void>;
export { lineIssue };
