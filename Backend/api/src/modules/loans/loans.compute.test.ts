import { describe, expect, it } from 'vitest';

import { emiCoversInterest, emiFor, monthInterest, schedule } from './loans.compute.js';
import { addMonths } from '../../common/dates.js';

describe('addMonths', () => {
  it('holds a month end to the shorter month and crosses years', () => {
    expect(addMonths('2025-01-31', 1)).toBe('2025-02-28');
    expect(addMonths('2025-12-15', 1)).toBe('2026-01-15');
    expect(addMonths('2025-01-31', 2)).toBe('2025-03-31');
    expect(addMonths('2025-01-10', -1)).toBe('2024-12-10');
  });
});

describe('instalment', () => {
  it('matches the reducing-balance formula, rounded up to the rupee', () => {
    // 5,00,000 at 10 % over 60 months = 10,623.52
    expect(emiFor('500000', '10', 60).toFixed(2)).toBe('10624.00');
    expect(emiFor('120000', '0', 12).toFixed(2)).toBe('10000.00');
  });
  it('knows an instalment that would never pay the loan off', () => {
    expect(monthInterest('500000', '12').toFixed(2)).toBe('5000.00');
    expect(emiCoversInterest('5000', '500000', '12')).toBe(false);
    expect(emiCoversInterest('5000.01', '500000', '12')).toBe(true);
  });
});

describe('schedule', () => {
  const rows = schedule({ outstanding: '500000', annualRate: '10', emi: '10624', firstDueDate: '2025-05-31', paid: 0 });
  it('pays exactly what was borrowed and ends at zero', () => {
    expect(rows).toHaveLength(60);
    expect(rows.reduce((s, r) => s + Math.round(Number(r.principal) * 100), 0)).toBe(50_000_000);
    expect(rows.at(-1)!.closing).toBe('0.00');
    expect(Number(rows.at(-1)!.amount)).toBeLessThan(10624);
  });
  it('splits the first instalment and keeps month ends', () => {
    expect(rows[0]).toMatchObject({ number: 1, dueDate: '2025-05-31', interest: '4166.67', principal: '6457.33', closing: '493542.67' });
    expect(rows[1]!.dueDate).toBe('2025-06-30');
  });
  it('goes on from the instalments already paid', () => {
    expect(schedule({ outstanding: '1000', annualRate: '12', emi: '600', firstDueDate: '2025-05-01', paid: 3 }).map((r) => [r.number, r.dueDate, r.amount])).toEqual([
      [4, '2025-08-01', '600.00'],
      [5, '2025-09-01', '414.10'],
    ]);
  });
  it('keeps the old rate for an instalment due before the new one starts', () => {
    const changes = [{ effectiveOn: '2025-06-15', rate: '12', emi: '600' }];
    expect(schedule({ outstanding: '10000', annualRate: '24', emi: '900', firstDueDate: '2025-05-15', paid: 0, changes }).slice(0, 2).map((r) => [r.dueDate, r.interest, r.amount])).toEqual([
      ['2025-05-15', '100.00', '600.00'],
      ['2025-06-15', '190.00', '900.00'],
    ]);
  });
  it('is empty for a finished loan and stops when nothing would be repaid', () => {
    expect(schedule({ outstanding: '0', annualRate: '12', emi: '600', firstDueDate: '2025-05-01', paid: 3 })).toEqual([]);
    expect(schedule({ outstanding: '100000', annualRate: '12', emi: '1000', firstDueDate: '2025-05-01', paid: 0 })).toEqual([]);
  });
});
