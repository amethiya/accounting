import { describe, expect, it } from 'vitest';

import { dailyBalances, itemDates, lowPoints, weekly } from './cash-plan.compute.js';

const TODAY = '2026-12-23';
const entry = (date: string, direction: 'in' | 'out', amount: string) => ({ date, direction, amount });

describe('days a planned item falls on', () => {
  const item = (over: object) => ({ repeat: 'month' as const, startsOn: '2026-10-31', endsOn: null, ...over });
  it('keeps a month end at the month end', () => {
    expect(itemDates(item({}), TODAY, '2027-03-22')).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
  });
  it('repeats weekly, quarterly and yearly from its own first day', () => {
    expect(itemDates(item({ repeat: 'week', startsOn: '2026-12-22' }), TODAY, '2027-01-06')).toEqual(['2026-12-29', '2027-01-05']);
    expect(itemDates(item({ repeat: 'quarter', startsOn: '2026-10-15' }), TODAY, '2027-03-22')).toEqual(['2027-01-15']);
    expect(itemDates(item({ repeat: 'year', startsOn: '2024-02-29' }), TODAY, '2027-03-22')).toEqual(['2027-02-28']);
  });
  it('counts both ends, stops at the end date, and drops a one-time item that has passed', () => {
    expect(itemDates(item({ repeat: 'once', startsOn: TODAY }), TODAY, TODAY)).toEqual([TODAY]);
    expect(itemDates(item({ repeat: 'once', startsOn: '2026-12-22' }), TODAY, '2027-03-22')).toEqual([]);
    expect(itemDates(item({ endsOn: '2027-01-30' }), TODAY, '2027-03-22')).toEqual(['2026-12-31']);
  });
});

describe('balances', () => {
  const days = dailyBalances('1000.00', [entry(TODAY, 'out', '250.50'), entry('2026-12-25', 'out', '1000.00'), entry('2026-12-25', 'in', '100.25'), entry('2026-12-30', 'in', '500.00')], TODAY, 10);
  it('carries each day into the next', () => {
    expect(days).toHaveLength(10);
    expect(days.map((d) => d.balance)).toEqual(['749.50', '749.50', '-150.25', '-150.25', '-150.25', '-150.25', '-150.25', '349.75', '349.75', '349.75']);
    expect(days[2]).toMatchObject({ date: '2026-12-25', in: '100.25', out: '1000.00' });
  });
  it('adds up by week, with a short last week', () => {
    expect(weekly(days)).toEqual([
      { from: TODAY, to: '2026-12-29', in: '100.25', out: '1250.50', balance: '-150.25' },
      { from: '2026-12-30', to: '2027-01-01', in: '500.00', out: '0.00', balance: '349.75' },
    ]);
  });
  it('names the lowest day and the first day under the limit', () => {
    expect(lowPoints(days, '0')).toEqual({ lowest: { date: '2026-12-25', balance: '-150.25' }, firstBelow: { date: '2026-12-25', balance: '-150.25' } });
    expect(lowPoints(days, '750').firstBelow?.date).toBe(TODAY);
    expect(lowPoints(dailyBalances('10.00', [], TODAY, 3), '10')).toEqual({ lowest: { date: TODAY, balance: '10.00' }, firstBelow: null });
  });
});
