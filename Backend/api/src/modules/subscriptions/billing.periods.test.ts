import { describe, expect, it } from 'vitest';

import { addMonths, amountsOf, firstPeriod, nextPeriod, periodOf } from './billing.periods.js';
import { meterLevel, readOnlyFrom } from './subscriptions.entitlements.js';

describe('billing periods', () => {
  it('ends on the last day of a shorter month and returns to the 31st', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(periodOf('2026-01-31', 'month', 0)).toEqual({ start: '2026-01-31', end: '2026-02-27' });
    expect(periodOf('2026-01-31', 'month', 1)).toEqual({ start: '2026-02-28', end: '2026-03-30' });
    expect(periodOf('2026-01-31', 'month', 2).start).toBe('2026-03-31');
  });

  it('leaves no gap and no overlap over three years of months', () => {
    let current = firstPeriod('2026-08-30', 'month');
    for (let i = 0; i < 36; i += 1) {
      const next = nextPeriod(current, 'month', 'month');
      const dayAfter = new Date(`${current.end}T00:00:00Z`);
      dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
      expect(next.start).toBe(dayAfter.toISOString().slice(0, 10));
      current = next;
    }
    expect(current.start).toBe('2029-08-30');
  });

  it('starts a new count when the plan changes from yearly to monthly', () => {
    const year = firstPeriod('2026-04-01', 'year');
    expect(year.end).toBe('2027-03-31');
    expect(nextPeriod(year, 'year', 'month')).toEqual({ anchor: '2027-04-01', index: 0, start: '2027-04-01', end: '2027-04-30' });
  });
});

describe('bill amounts', () => {
  it('multiplies the price per client, then adds tax rounded half up', () => {
    expect(amountsOf({ basePrice: '999.00', pricePerClient: '49.50', clientCount: 3, taxRate: '18.00' })).toEqual({ subtotal: '1147.50', taxAmount: '206.55', total: '1354.05' });
    expect(amountsOf({ basePrice: '0.25', pricePerClient: '0', clientCount: 0, taxRate: '18' })).toEqual({ subtotal: '0.25', taxAmount: '0.05', total: '0.30' });
  });

  it('adds no tax when finance has not entered a rate', () => {
    expect(amountsOf({ basePrice: '100', pricePerClient: '0', clientCount: 0, taxRate: null })).toEqual({ subtotal: '100.00', taxAmount: '0.00', total: '100.00' });
  });
});

describe('warnings', () => {
  it('warns at 80% and says when a limit is reached', () => {
    expect(meterLevel(79, 100)).toBe('ok');
    expect(meterLevel(80, 100)).toBe('warning');
    expect(meterLevel(100, 100)).toBe('reached');
    expect(meterLevel(5000, null)).toBe('ok');
  });

  it('names the first day changes stop', () => {
    const base = { trialEndsAt: null, periodEnd: '2027-03-31', oldestDue: null, graceDays: 30 };
    expect(readOnlyFrom({ ...base, state: 'active' })).toBeNull();
    expect(readOnlyFrom({ ...base, state: 'past_due', oldestDue: '2026-04-08' })).toBe('2026-05-09');
    expect(readOnlyFrom({ ...base, state: 'cancelled' })).toBe('2027-04-01');
    expect(readOnlyFrom({ ...base, state: 'trialing', periodEnd: null, trialEndsAt: new Date('2026-04-15T20:00:00Z') })).toBe('2026-04-16');
  });
});
