import type { LateInterestPeriod } from '@books/shared';
import { Decimal } from 'decimal.js';

import { daysBetween } from '../../common/module-kit.js';
import { addDays } from '../accounting/accounting.rules.js';

/** T-6703: simple interest on what was still unpaid, day by day. Pure arithmetic; nothing is read or posted here. */
const DAYS_IN_YEAR = 365;

export interface LateBill {
  amount: string;
  dueDate: string;
  freeDays: number;
  annualRate: string;
  /** What lowered (or, below zero, raised) the bill, and on which day. Any order. */
  changes: readonly { date: string; amount: string }[];
}

/**
 * The stretches of late days inside `from`..`to` (both counted). The day a payment arrives still counts on the amount it
 * found unpaid, so a bill due on the 1st and paid on the 11th is ten days late. Interest is rounded to paise per stretch.
 */
export function latePeriods(bill: LateBill, from: string, to: string): LateInterestPeriod[] {
  const firstLate = addDays(bill.dueDate, bill.freeDays + 1);
  let day = firstLate > from ? firstLate : from;
  if (day > to) return [];
  const byDay = new Map<string, Decimal>();
  let balance = new Decimal(bill.amount);
  for (const c of bill.changes) {
    if (c.date < day) balance = balance.minus(c.amount);
    else if (c.date < to) byDay.set(c.date, (byDay.get(c.date) ?? new Decimal(0)).plus(c.amount));
  }
  const out: LateInterestPeriod[] = [];
  const close = (until: string): void => {
    if (balance.lte(0)) return;
    const days = daysBetween(day, until) + 1;
    const interest = balance.times(bill.annualRate).times(days).div(100 * DAYS_IN_YEAR);
    out.push({ from: day, to: until, days, balance: balance.toFixed(2), interest: interest.toFixed(2, Decimal.ROUND_HALF_UP) });
  };
  for (const date of [...byDay.keys()].sort()) {
    const drop = byDay.get(date)!;
    if (drop.isZero()) continue;
    close(date);
    balance = balance.minus(drop);
    day = addDays(date, 1);
  }
  close(to);
  return out;
}
