import { describe, expect, it } from 'vitest';

import { latePeriods } from './late-interest.compute.js';

const bill = { amount: '100000.00', dueDate: '2026-06-01', freeDays: 0, annualRate: '18', changes: [] };

describe('interest on a bill paid late', () => {
  it('counts the days after the due date up to the day it is paid', () => {
    expect(latePeriods({ ...bill, changes: [{ date: '2026-06-11', amount: '100000.00' }] }, '2026-04-01', '2027-03-31')).toEqual([
      { from: '2026-06-02', to: '2026-06-11', days: 10, balance: '100000.00', interest: '493.15' },
    ]);
  });
  it('charges nothing on time, on the due date or inside the free days', () => {
    expect(latePeriods({ ...bill, changes: [{ date: '2026-06-01', amount: '100000.00' }] }, '2026-04-01', '2027-03-31')).toEqual([]);
    expect(latePeriods({ ...bill, freeDays: 10, changes: [{ date: '2026-06-11', amount: '100000.00' }] }, '2026-04-01', '2027-03-31')).toEqual([]);
  });
  it('lowers the amount after a part payment, and raises it again when a cheque bounces', () => {
    const rows = latePeriods({ ...bill, changes: [{ date: '2026-06-06', amount: '40000.00' }, { date: '2026-06-09', amount: '-40000.00' }] }, '2026-04-01', '2026-06-10');
    expect(rows.map((r) => [r.days, r.balance])).toEqual([[5, '100000.00'], [3, '60000.00'], [1, '100000.00']]);
  });
  it('counts only the days inside the chosen period', () => {
    expect(latePeriods(bill, '2026-07-01', '2026-07-31')).toEqual([{ from: '2026-07-01', to: '2026-07-31', days: 31, balance: '100000.00', interest: '1528.77' }]);
  });
  it('uses what was left when the period opens, and stops when nothing is owed', () => {
    expect(latePeriods({ ...bill, changes: [{ date: '2026-06-20', amount: '99000.00' }] }, '2026-07-01', '2026-07-31')[0]?.balance).toBe('1000.00');
    expect(latePeriods({ ...bill, changes: [{ date: '2026-06-20', amount: '100500.00' }] }, '2026-07-01', '2026-07-31')).toEqual([]);
  });
});
