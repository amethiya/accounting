import { addDays } from './accounting.rules.js';
import type { AccountingCtx } from './accounting.types.js';
import { listFrozenStock } from './accounting.year-end.repository.js';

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

/**
 * Memoises figures for one report run (a monthly P&L asks for the same boundary twice).
 *
 * T-2002 D7 (Q-YE-02 A): the closing stock of a CLOSED year is the figure stored when it was closed, on that year's last
 * day and as the next year's opening stock, so a later change of item cost or valuation method cannot move it. Reopening
 * the year removes the freeze.
 */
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
  let frozen: Promise<Map<string, StockFigure>> | null = null;
  const frozenAt = async (yearEnd: string): Promise<StockFigure | undefined> => {
    frozen ??= listFrozenStock(ctx.client, ctx.companyId).then((rows) => new Map(rows.map((r) => [r.endDate, { value: r.value, costMissingCount: r.costMissingCount }])));
    return (await frozen).get(yearEnd);
  };
  return {
    opening: (date) => memo(o, date, async () => (await frozenAt(addDays(date, -1))) ?? openingStock(ctx, date)),
    closing: (date) => memo(c, date, async () => (await frozenAt(date)) ?? closingStock(ctx, date)),
  };
}
