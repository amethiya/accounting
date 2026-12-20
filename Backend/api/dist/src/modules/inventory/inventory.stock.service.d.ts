import { type InventorySummaryResponse, type ItemLedgerQuery, type ItemLedgerResponse, type LowStockQuery, type LowStockResponse, type SetValuationMethodBody, type StockByGodownQuery, type StockByGodownResponse, type StockSummaryQuery, type StockSummaryResponse, type StockValuationQuery, type StockValuationResponse, type ValuationMethodsResponse } from '@books/shared';
import type { InventoryCtx } from './inventory.types.js';
export declare function stockSummary(ctx: InventoryCtx, query: StockSummaryQuery, valuesVisible: boolean): Promise<StockSummaryResponse>;
export declare function stockByGodown(ctx: InventoryCtx, query: StockByGodownQuery, valuesVisible: boolean): Promise<StockByGodownResponse>;
export declare function itemLedgerPage(ctx: InventoryCtx, itemId: string, query: ItemLedgerQuery, valuesVisible: boolean): Promise<ItemLedgerResponse>;
/** Name of a godown for a report's filter line; not-found answers like every godown filter. */
export declare function godownNameOf(ctx: InventoryCtx, godownId: string): Promise<string>;
/**
 * T-1708 D2: valuation as on a date, every row a value. The same `valuationAsOf` replay the summary uses, so the
 * total is the closing stock the balance sheet shows. Negative stock is shown as it is (Q-INV-10 A). Inactive
 * items appear only while they hold stock (T-1203 D4). `total` is the number of rows, `totals` cover every row.
 */
export declare function stockValuationReport(ctx: InventoryCtx, query: StockValuationQuery): Promise<StockValuationResponse>;
/**
 * T-1708 D3: active items at or below their reorder level (the `isLow` rule, tested on the company-wide quantity
 * as in T-1203 D5). With `godownId` the quantity and shortfall shown are that godown's. Quantities only: no cost
 * or value for anyone. Sorted by shortfall, largest first.
 */
export declare function lowStockReport(ctx: InventoryCtx, query: LowStockQuery): Promise<LowStockResponse>;
export declare function inventorySummary(ctx: InventoryCtx): Promise<InventorySummaryResponse>;
export declare function valuationMethodsView(ctx: InventoryCtx): Promise<ValuationMethodsResponse>;
export declare function setValuationMethodView(ctx: InventoryCtx, financialYearId: string, body: SetValuationMethodBody): Promise<ValuationMethodsResponse>;
