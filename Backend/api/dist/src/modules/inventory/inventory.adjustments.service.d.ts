import type { AdjustmentBody, AdjustmentDetail, InventoryDocSummary, ListInventoryDocsQuery, Paginated, StockWarning } from '@books/shared';
import type { InventoryCtx } from './inventory.types.js';
export declare function viewAdjustment(ctx: InventoryCtx, id: string, valuesVisible: boolean, warnings?: StockWarning[]): Promise<{
    adjustment: AdjustmentDetail;
    warnings: StockWarning[];
}>;
export declare function listAdjustments(ctx: InventoryCtx, query: ListInventoryDocsQuery): Promise<Paginated<InventoryDocSummary>>;
export declare function getAdjustment(ctx: InventoryCtx, id: string, valuesVisible: boolean): Promise<AdjustmentDetail>;
export declare function createAdjustment(ctx: InventoryCtx, body: AdjustmentBody & {
    post?: boolean;
}, opts: {
    valuesVisible: boolean;
}): Promise<{
    adjustment: AdjustmentDetail;
    warnings: StockWarning[];
}>;
export declare function updateAdjustment(ctx: InventoryCtx, id: string, body: AdjustmentBody & {
    expectedVersion: number;
}, opts: {
    valuesVisible: boolean;
}): Promise<{
    adjustment: AdjustmentDetail;
    warnings: StockWarning[];
}>;
export declare function postAdjustment(ctx: InventoryCtx, id: string, opts: {
    expectedVersion: number;
    approvedBy?: string;
    valuesVisible: boolean;
}): Promise<{
    adjustment: AdjustmentDetail;
    warnings: StockWarning[];
}>;
export declare function discardAdjustment(ctx: InventoryCtx, id: string, expectedVersion: number, opts: {
    valuesVisible: boolean;
}): Promise<{
    adjustment: AdjustmentDetail;
}>;
