import type { InventoryCtx, PreviewMovementsResult, QuantityOnHandQuery, QuantityRow, RecordMovementsInput, RecordMovementsResult, StockSource, VoidMovementsResult } from './inventory.types.js';
/** Read-only dry run of `recordMovements`: the same errors and warnings, nothing written (D9). */
export declare function previewMovements(ctx: InventoryCtx, source: StockSource, input: RecordMovementsInput): Promise<PreviewMovementsResult>;
/** The one writer of the stock ledger. Returns the new movement ids and any negative-stock warnings. */
export declare function recordMovements(ctx: InventoryCtx, source: StockSource, input: RecordMovementsInput): Promise<RecordMovementsResult>;
/**
 * Voids every live movement of a source document (D4: history stays visible, nothing is
 * deleted). Every movement date must be open (D11). Voiding an inflow can leave stock
 * negative, so warnings are returned, never blocking.
 */
export declare function voidMovements(ctx: InventoryCtx, source: StockSource, reason: string): Promise<VoidMovementsResult>;
/**
 * The shared quantity read (D10): per goods item, opening stock from the item master
 * (D7: its virtual opening movement sits in the default godown) plus live movements
 * dated on or before `asOf`. Voided rows never count. M5/M6 call this for availability.
 */
export declare function quantityOnHand(ctx: InventoryCtx, query: QuantityOnHandQuery): Promise<QuantityRow[]>;
