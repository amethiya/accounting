import type { SharePortfolio, ShareTerm, ShareTradeKind } from '@books/shared';
import { Decimal } from 'decimal.js';

/**
 * Which shares a sale takes: always the oldest ones still held, in one scrip and one portfolio. The answer is worked
 * out from the trades every time and never stored, so what is held and what was sold can never disagree.
 */
export interface TradeLike {
  id: string;
  /** Order of entry, for trades of the same day. */
  seq: number;
  kind: ShareTradeKind;
  portfolio: SharePortfolio;
  date: string;
  quantity: string | null;
  /** What the shares of an opening or a purchase cost in all, or what a sale brought in after charges. */
  total: string;
  splitFrom: number | null;
  splitTo: number | null;
}
export interface Lot {
  tradeId: string;
  date: string;
  quantity: Decimal;
  cost: Decimal;
}
export interface Match {
  saleId: string;
  boughtOn: string;
  soldOn: string;
  quantity: Decimal;
  proceeds: Decimal;
  cost: Decimal;
  gain: Decimal;
  term: ShareTerm;
}
export interface Replay {
  lots: Lot[];
  matches: Map<string, Match[]>;
  /** The first sale that found too few shares, with how many there were. */
  short: { saleId: string; date: string; available: Decimal } | null;
}

/** On one day a split or bonus comes first, then what was bought, then what was sold. */
const RANK: Record<ShareTradeKind, number> = { split: 0, bonus: 0, opening: 1, buy: 1, sell: 2, intraday: 3, dividend: 3 };
const inOrder = (a: TradeLike, b: TradeLike) => (a.date < b.date ? -1 : a.date > b.date ? 1 : RANK[a.kind] - RANK[b.kind] || a.seq - b.seq);

/** The same day `months` later, or the last day of that month when it is shorter. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}
/** The first day on which a sale is long-term: held for MORE than the months, so the day after they are complete. */
export function longTermFrom(boughtOn: string, months: number): string {
  return new Date(Date.parse(`${addMonths(boughtOn, months)}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

const paise = (v: Decimal) => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

export function replay(trades: readonly TradeLike[], longTermMonths: number): Replay {
  let lots: Lot[] = [];
  const matches = new Map<string, Match[]>();
  for (const t of [...trades].sort(inOrder)) {
    if (t.kind === 'opening' || t.kind === 'buy' || t.kind === 'bonus') {
      lots.push({ tradeId: t.id, date: t.date, quantity: new Decimal(t.quantity ?? 0), cost: new Decimal(t.kind === 'bonus' ? 0 : t.total) });
      // An older holding entered late still goes out first.
      lots.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    } else if (t.kind === 'split') {
      lots = lots.map((l) => ({ ...l, quantity: l.quantity.times(t.splitTo ?? 1).div(t.splitFrom ?? 1).toDecimalPlaces(4, Decimal.ROUND_DOWN) })).filter((l) => l.quantity.gt(0));
    } else if (t.kind === 'sell') {
      const sold = new Decimal(t.quantity ?? 0);
      const held = lots.reduce((s, l) => s.plus(l.quantity), new Decimal(0));
      if (held.lt(sold)) return { lots, matches, short: { saleId: t.id, date: t.date, available: held } };
      matches.set(t.id, sell(lots, t, sold, longTermMonths));
      lots = lots.filter((l) => l.quantity.gt(0));
    }
  }
  return { lots, matches, short: null };
}

/** Takes `sold` shares off the oldest lots; the last piece carries what rounding leaves, so the pieces add up to the sale. */
function sell(lots: Lot[], t: TradeLike, sold: Decimal, months: number): Match[] {
  const out: Match[] = [];
  let left = sold;
  let moneyLeft = new Decimal(t.total);
  for (const lot of lots) {
    if (left.isZero()) break;
    const quantity = Decimal.min(left, lot.quantity);
    const whole = quantity.eq(lot.quantity);
    const cost = whole ? lot.cost : paise(lot.cost.times(quantity).div(lot.quantity));
    left = left.minus(quantity);
    const proceeds = left.isZero() ? moneyLeft : paise(new Decimal(t.total).times(quantity).div(sold));
    moneyLeft = moneyLeft.minus(proceeds);
    lot.quantity = lot.quantity.minus(quantity);
    lot.cost = lot.cost.minus(cost);
    out.push({ saleId: t.id, boughtOn: lot.date, soldOn: t.date, quantity, proceeds, cost, gain: proceeds.minus(cost), term: t.date >= longTermFrom(lot.date, months) ? 'long' : 'short' });
  }
  return out;
}

const signature = (m: Match[]) => m.map((x) => `${x.boughtOn}|${x.quantity.toFixed(4)}|${x.cost.toFixed(2)}|${x.term}`).join(';');
/** The first sale whose shares would no longer be the same ones, ignoring `except`. */
export function changedSale(before: Replay, after: Replay, except: string): string | null {
  for (const [saleId, was] of before.matches) {
    if (saleId === except) continue;
    const now = after.matches.get(saleId);
    if (!now || signature(was) !== signature(now)) return saleId;
  }
  return null;
}
