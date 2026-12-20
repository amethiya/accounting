import { type StockDirection, type StockMovementKind, type ValuationMethod } from '@books/shared';
import type { InventoryCtx } from './inventory.types.js';
export interface ValuationMethodEntry {
    financialYearId: string;
    label: string;
    startDate: string;
    endDate: string;
    /** The method in force for this year (explicit row, else the previous year's, else weighted average). */
    method: ValuationMethod;
    /** Whether this year has its own row. */
    explicit: boolean;
    setBy: string | null;
    setAt: string | null;
}
/** T-1203: the valuation method in force on `date` (explicit year row, else inherited, else weighted average). */
export declare function methodInForce(ctx: InventoryCtx, date: string): Promise<ValuationMethod>;
export declare function listValuationMethods(ctx: InventoryCtx): Promise<ValuationMethodEntry[]>;
/**
 * D7: allowed only while no live valued movement is dated in the year (or in the
 * following years that would inherit this method, until the next explicit row), and
 * the year does not start inside the locked period. A no-op when the year already
 * has this explicit method.
 */
export declare function setValuationMethod(ctx: InventoryCtx, financialYearId: string, method: ValuationMethod): Promise<ValuationMethodEntry>;
export interface ValuationRow {
    itemId: string;
    /** 4 dp. Company-wide, or the godown's quantity when `godownId` is given. May be negative. */
    quantity: string;
    /** 4 dp. The company unit cost at the date (D3). */
    unitCost: string;
    /** 2 dp. */
    value: string;
    costMissing: boolean;
}
export interface ValuationResult {
    rows: ValuationRow[];
    /** 2 dp: the sum of the rows' values. */
    totalValue: string;
}
export declare function valuationAsOf(ctx: InventoryCtx, query: {
    asOf: string;
    itemIds?: string[];
    godownId?: string;
}): Promise<ValuationResult>;
export interface LedgerSnapshot {
    quantity: string;
    unitCost: string;
    value: string;
}
export interface LedgerRow {
    /** `null` for the virtual opening row. */
    movementId: string | null;
    date: string;
    isOpening: boolean;
    kind: StockMovementKind | null;
    direction: StockDirection;
    godownId: string;
    sourceModule: string | null;
    sourceType: string | null;
    sourceId: string | null;
    /** Unsigned movement quantity, 4 dp. */
    quantity: string;
    unitCost: string;
    inValue: string;
    outValue: string;
    /** Running quantity after the row (the godown's when filtered), 4 dp. */
    balanceQuantity: string;
    /** Running value after the row (D3: valued at the company unit cost when filtered), 2 dp. */
    balanceValue: string;
    costMissing: boolean;
}
export interface ItemLedgerResult {
    opening: LedgerSnapshot;
    rows: LedgerRow[];
    closing: LedgerSnapshot & {
        costMissing: boolean;
    };
}
export declare function itemLedger(ctx: InventoryCtx, query: {
    itemId: string;
    from: string;
    to: string;
    godownId?: string;
}): Promise<ItemLedgerResult>;
export interface StockFigureResult {
    /** 2 dp. */
    value: string;
    costMissingCount: number;
}
/**
 * T-1704 D2: the closing stock value at the end of `date` (the whole-company valuation as of that day) and the
 * number of items whose value rests on a missing cost (Q-INV-10 A).
 */
export declare function closingStockValue(ctx: InventoryCtx, date: string): Promise<StockFigureResult>;
/**
 * T-1704 D2: opening stock of a period starting on `date`: S0 when `date` is on or before the books start,
 * else the closing stock of the day before, so each financial year opens with the previous year's closing stock.
 */
export declare function openingStockValue(ctx: InventoryCtx, date: string): Promise<StockFigureResult>;
