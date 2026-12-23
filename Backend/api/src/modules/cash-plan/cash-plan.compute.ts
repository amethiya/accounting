import { recurringSchedule, type CashDirection, type CashEntryView, type CashPlanDay, type CashPlanWeek, type CashRepeat } from '@books/shared';
import { Decimal } from 'decimal.js';

import { addDays } from '../accounting/accounting.rules.js';

/** Pure sums for the 90-day cash plan. `today` is always passed in; nothing here reads a clock or the database. */
export interface PlannedItem {
  direction: CashDirection;
  amount: string;
  repeat: CashRepeat;
  startsOn: string;
  endsOn: string | null;
}

const STEP = { week: ['week', 1], month: ['month', 1], quarter: ['month', 3], year: ['year', 1] } as const;

/** The days a planned item falls on from `from` to `until`, both included. */
export function itemDates(item: Pick<PlannedItem, 'repeat' | 'startsOn' | 'endsOn'>, from: string, until: string): string[] {
  const last = item.endsOn !== null && item.endsOn < until ? item.endsOn : until;
  if (item.repeat === 'once') return item.startsOn >= from && item.startsOn <= last ? [item.startsOn] : [];
  const [unit, every] = STEP[item.repeat];
  const schedule = { unit, every, dayOfMonth: null, startDate: item.startsOn, endDate: null, maxOccurrences: null };
  const out: string[] = [];
  for (let day = recurringSchedule.firstOnOrAfter(schedule, from); day <= last; day = recurringSchedule.firstAfter(schedule, day)) out.push(day);
  return out;
}

const sum = (values: Decimal.Value[]): Decimal => values.reduce<Decimal>((s, v) => s.plus(v), new Decimal(0));

/** The balance at the end of each day, `days` of them starting today. */
export function dailyBalances(opening: string, entries: Pick<CashEntryView, 'date' | 'direction' | 'amount'>[], today: string, days: number): CashPlanDay[] {
  const byDay = new Map<string, { in: Decimal; out: Decimal }>();
  for (const e of entries) {
    const day = byDay.get(e.date) ?? { in: new Decimal(0), out: new Decimal(0) };
    day[e.direction] = day[e.direction].plus(e.amount);
    byDay.set(e.date, day);
  }
  let balance = new Decimal(opening);
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i);
    const moved = byDay.get(date);
    balance = balance.plus(moved?.in ?? 0).minus(moved?.out ?? 0);
    return { date, in: (moved?.in ?? new Decimal(0)).toFixed(2), out: (moved?.out ?? new Decimal(0)).toFixed(2), balance: balance.toFixed(2) };
  });
}

/** The same days, seven at a time from today. */
export function weekly(days: CashPlanDay[]): CashPlanWeek[] {
  const out: CashPlanWeek[] = [];
  for (let i = 0; i < days.length; i += 7) {
    const week = days.slice(i, i + 7);
    const last = week[week.length - 1]!;
    out.push({ from: week[0]!.date, to: last.date, in: sum(week.map((d) => d.in)).toFixed(2), out: sum(week.map((d) => d.out)).toFixed(2), balance: last.balance });
  }
  return out;
}

/** The first of the lowest days, and the first day under the limit. */
export function lowPoints(days: CashPlanDay[], minBalance: string): { lowest: { date: string; balance: string }; firstBelow: { date: string; balance: string } | null } {
  const point = (d: CashPlanDay) => ({ date: d.date, balance: d.balance });
  const lowest = days.reduce((low, d) => (new Decimal(d.balance).lt(low.balance) ? d : low));
  const below = days.find((d) => new Decimal(d.balance).lt(minBalance));
  return { lowest: point(lowest), firstBelow: below ? point(below) : null };
}
