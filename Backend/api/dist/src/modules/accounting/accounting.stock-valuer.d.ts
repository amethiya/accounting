import type { AccountingCtx } from './accounting.types.js';
/**
 * T-1704 D1: the periodic stock-valuer registry (Q-INV-07 A, Tally-style). Stock movements never post vouchers;
 * the P&L, balance sheet and trial balance read opening and closing stock as computed figures from here.
 * Inventory registers its valuer at module load (inventory already imports accounting, so a direct import back
 * would be a cycle; same pattern as the void-guard registry). With nothing registered both figures are 0.00.
 */
export interface StockFigure {
    /** 2 dp decimal string. */
    value: string;
    /** Items valued with no recorded cost (Q-INV-10 A). */
    costMissingCount: number;
}
export interface PeriodicStockValuer {
    openingValue: (ctx: AccountingCtx, date: string) => Promise<StockFigure>;
    closingValue: (ctx: AccountingCtx, date: string) => Promise<StockFigure>;
}
export declare function registerPeriodicStockValuer(next: PeriodicStockValuer): void;
export declare function openingStock(ctx: AccountingCtx, date: string): Promise<StockFigure>;
export declare function closingStock(ctx: AccountingCtx, date: string): Promise<StockFigure>;
/** Memoises figures for one report run (a monthly P&L asks for the same boundary twice). */
export declare function cachedStock(ctx: AccountingCtx): {
    opening: (date: string) => Promise<StockFigure>;
    closing: (date: string) => Promise<StockFigure>;
};
