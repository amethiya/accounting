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

const ZERO_FIGURE: StockFigure = { value: '0.00', costMissingCount: 0 };

let valuer: PeriodicStockValuer | null = null;

export function registerPeriodicStockValuer(next: PeriodicStockValuer): void {
  valuer = next;
}

export async function openingStock(ctx: AccountingCtx, date: string): Promise<StockFigure> {
  return valuer ? valuer.openingValue(ctx, date) : ZERO_FIGURE;
}

export async function closingStock(ctx: AccountingCtx, date: string): Promise<StockFigure> {
  return valuer ? valuer.closingValue(ctx, date) : ZERO_FIGURE;
}

/** Memoises figures for one report run (a monthly P&L asks for the same boundary twice). */
export function cachedStock(ctx: AccountingCtx): {
  opening: (date: string) => Promise<StockFigure>;
  closing: (date: string) => Promise<StockFigure>;
} {
  const o = new Map<string, Promise<StockFigure>>();
  const c = new Map<string, Promise<StockFigure>>();
  const memo = (m: Map<string, Promise<StockFigure>>, date: string, load: () => Promise<StockFigure>): Promise<StockFigure> => {
    let p = m.get(date);
    if (!p) {
      p = load();
      m.set(date, p);
    }
    return p;
  };
  return {
    opening: (date) => memo(o, date, () => openingStock(ctx, date)),
    closing: (date) => memo(c, date, () => closingStock(ctx, date)),
  };
}
