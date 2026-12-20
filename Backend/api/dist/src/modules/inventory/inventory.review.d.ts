import type { AdjustmentBody, AdjustmentDetail, InventoryDocType, StockWarning, TransferBody, TransferDetail } from '@books/shared';
import type { ReviewCtx } from '../review/review.service.js';
/** A draft that has a review item is approved or discarded through `/review/items/:id/*`, never directly. */
export declare function assertNotUnderReview(ctx: ReviewCtx, type: InventoryDocType, id: string): Promise<void>;
export declare function updateTransfer(ctx: ReviewCtx, id: string, body: TransferBody & {
    expectedVersion: number;
}, opts: {
    valuesVisible: boolean;
}): Promise<{
    transfer: TransferDetail;
    warnings: StockWarning[];
}>;
export declare function updateAdjustment(ctx: ReviewCtx, id: string, body: AdjustmentBody & {
    expectedVersion: number;
}, opts: {
    valuesVisible: boolean;
}): Promise<{
    adjustment: AdjustmentDetail;
    warnings: StockWarning[];
}>;
/** A void of a posted document also voids its review item, in the same transaction. */
export declare function afterVoid(ctx: ReviewCtx, type: InventoryDocType, id: string, reason: string): Promise<void>;
