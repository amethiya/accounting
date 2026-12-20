import type { StockDirection, StockMovementKind, StockWarning } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * Every inventory service function runs in the CALLER's transaction through
 * `ctx.client` (already carrying the company session variables) and never
 * begins, commits or rolls back. The services take no permission decisions
 * (the routes do), exactly like the voucher engine (T-0801 D9).
 */
export interface InventoryActor {
    userId: string;
    ip?: string;
    requestId?: string;
}
export interface InventoryCtx {
    client: PoolClient;
    companyId: string;
    actor: InventoryActor;
}
/** The document a stock movement belongs to (T-1201 D9). */
export interface StockSource {
    module: string;
    type: string;
    id: string;
}
export interface MovementLineInput {
    itemId: string;
    godownId: string;
    direction: StockDirection;
    kind: StockMovementKind;
    /** Decimal string, strictly positive. */
    quantity: string;
    /** Decimal string; `in` movements of a valued kind only (T-1201 D8). */
    unitCost?: string | null;
    sourceLineId?: string | null;
}
export interface RecordMovementsInput {
    /** The single movement date of the document (Q-REV-07 A: stock date = document date). */
    date: string;
    lines: MovementLineInput[];
}
export interface RecordMovementsResult {
    movementIds: string[];
    warnings: StockWarning[];
}
export interface PreviewMovementsResult {
    warnings: StockWarning[];
}
export interface VoidMovementsResult {
    voidedCount: number;
    warnings: StockWarning[];
}
export interface QuantityOnHandQuery {
    itemIds?: string[];
    godownId?: string;
    asOf: string;
}
export interface QuantityRow {
    itemId: string;
    /** Decimal string, 4 dp. May be negative (Q-INV-05 A). */
    quantity: string;
}
