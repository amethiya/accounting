import { Decimal } from 'decimal.js';

import { addDays } from './subscriptions.entitlements.js';

/** T-2203: the calendar and money arithmetic of a bill. Pure, days are YYYY-MM-DD. */

export type Cycle = 'month' | 'year';

/** `day` plus n months, on the last day of a shorter month: 31 January + 1 = 28 or 29 February. */
export function addMonths(day: string, n: number): string {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** Period n (from 0) counted from the anchor, so a subscription begun on the 31st returns to the 31st. */
export function periodOf(anchor: string, cycle: Cycle, index: number): { start: string; end: string } {
  const months = cycle === 'year' ? 12 : 1;
  return { start: addMonths(anchor, index * months), end: addDays(addMonths(anchor, (index + 1) * months), -1) };
}

export interface Anchored {
  anchor: string;
  index: number;
  start: string;
  end: string;
}

/** The period after the current one. A plan with another cycle starts a new count from the day after. */
export function nextPeriod(current: Anchored, currentCycle: Cycle, nextCycle: Cycle): Anchored {
  const continues = currentCycle === nextCycle && periodOf(current.anchor, currentCycle, current.index).end === current.end;
  if (continues) {
    const index = current.index + 1;
    return { anchor: current.anchor, index, ...periodOf(current.anchor, nextCycle, index) };
  }
  return firstPeriod(addDays(current.end, 1), nextCycle);
}

export function firstPeriod(start: string, cycle: Cycle): Anchored {
  return { anchor: start, index: 0, ...periodOf(start, cycle, 0) };
}

export interface Amounts {
  subtotal: string;
  taxAmount: string;
  total: string;
}

/** `taxRate` null = no tax is added. Rounded half up to the paisa, once, on the subtotal. */
export function amountsOf(p: { basePrice: string; pricePerClient: string; clientCount: number; taxRate: string | null }): Amounts {
  const subtotal = new Decimal(p.basePrice).plus(new Decimal(p.pricePerClient).times(p.clientCount));
  const tax = subtotal.times(p.taxRate ?? 0).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return { subtotal: subtotal.toFixed(2), taxAmount: tax.toFixed(2), total: subtotal.plus(tax).toFixed(2) };
}
