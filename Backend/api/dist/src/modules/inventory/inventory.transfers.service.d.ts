import type { InventoryDocSummary, ListInventoryDocsQuery, Paginated, StockWarning, TransferBody, TransferDetail } from '@books/shared';
import type { InventoryCtx } from './inventory.types.js';
export declare function listTransfers(ctx: InventoryCtx, query: ListInventoryDocsQuery): Promise<Paginated<InventoryDocSummary>>;
export declare function getTransfer(ctx: InventoryCtx, id: string, valuesVisible: boolean): Promise<TransferDetail>;
/** D1/D5: always saved as a draft; with `post` the shared posting path runs right after (the controller has passed the gates). */
export declare function createTransfer(ctx: InventoryCtx, body: TransferBody & {
    post?: boolean;
}, opts: {
    valuesVisible: boolean;
}): Promise<{
    transfer: TransferDetail;
    warnings: StockWarning[];
}>;
/** D8: replaces the header fields and all lines of a draft. */
export declare function updateTransfer(ctx: InventoryCtx, id: string, body: TransferBody & {
    expectedVersion: number;
}, opts: {
    valuesVisible: boolean;
}): Promise<{
    transfer: TransferDetail;
    warnings: StockWarning[];
}>;
export declare function postTransfer(ctx: InventoryCtx, id: string, opts: {
    expectedVersion: number;
    approvedBy?: string;
    valuesVisible: boolean;
}): Promise<{
    transfer: TransferDetail;
    warnings: StockWarning[];
}>;
export declare function discardTransfer(ctx: InventoryCtx, id: string, expectedVersion: number, opts: {
    valuesVisible: boolean;
}): Promise<{
    transfer: TransferDetail;
}>;
export declare function viewTransfer(ctx: InventoryCtx, id: string, valuesVisible: boolean, warnings: StockWarning[]): Promise<{
    transfer: TransferDetail;
    warnings: StockWarning[];
}>;
