import type { InventoryCtx as GodownCtx } from './inventory.types.js';
/** T-1302: the godown reads sales needs (public service interface, never the repository). */
export interface GodownRef {
    id: string;
    name: string;
    isDefault: boolean;
    status: 'active' | 'inactive';
}
export declare function getGodownsByIds(ctx: GodownCtx, ids: string[]): Promise<GodownRef[]>;
export declare function getDefaultGodown(ctx: GodownCtx): Promise<GodownRef | null>;
export { previewMovements, quantityOnHand, recordMovements, voidMovements } from './inventory.ledger.js';
export { DEFAULT_GODOWN_NAME, provisionCompanyDefaults } from './inventory.provisioning.js';
export { registerStockSource } from './inventory.sources.js';
export type { InventoryCtx, MovementLineInput, PreviewMovementsResult, QuantityOnHandQuery, QuantityRow, RecordMovementsInput, RecordMovementsResult, StockSource, VoidMovementsResult, } from './inventory.types.js';
export { itemLedger, listValuationMethods, setValuationMethod, valuationAsOf } from './inventory.valuation.service.js';
export type { ItemLedgerResult, LedgerRow, LedgerSnapshot, ValuationMethodEntry, ValuationResult, ValuationRow, } from './inventory.valuation.service.js';
