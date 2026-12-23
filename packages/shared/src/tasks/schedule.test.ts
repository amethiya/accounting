import { describe, expect, it } from 'vitest';

import { nextTaskOccurrence, taskOccurrences } from './schedule.js';

describe('taskOccurrences', () => {
  it('counts a monthly due date from the month that ended', () => {
    expect(taskOccurrences({ frequency: 'monthly', dueDay: 11, dueMonthOffset: 1 }, '2026-12-11', '2027-01-11')).toEqual([
      { periodStart: '2026-11-01', dueOn: '2026-12-11' },
      { periodStart: '2026-12-01', dueOn: '2027-01-11' },
    ]);
  });

  it('uses April-based quarters, across the calendar year', () => {
    expect(taskOccurrences({ frequency: 'quarterly', dueDay: 13, dueMonthOffset: 1 }, '2026-12-23', '2027-04-30')).toEqual([
      { periodStart: '2026-10-01', dueOn: '2027-01-13' },
      { periodStart: '2027-01-01', dueOn: '2027-04-13' },
    ]);
  });

  it('counts a yearly due date from March', () => {
    expect(nextTaskOccurrence({ frequency: 'yearly', dueDay: 31, dueMonthOffset: 4 }, '2026-12-23')).toEqual({ periodStart: '2026-04-01', dueOn: '2027-07-31' });
    expect(nextTaskOccurrence({ frequency: 'yearly', dueDay: 31, dueMonthOffset: 12 }, '2026-12-23')).toEqual({ periodStart: '2025-04-01', dueOn: '2027-03-31' });
  });

  it('uses the last day of a shorter month, leap years included', () => {
    const s = { frequency: 'monthly', dueDay: 31, dueMonthOffset: 0 } as const;
    expect(taskOccurrences(s, '2027-02-01', '2027-02-28').map((o) => o.dueOn)).toEqual(['2027-02-28']);
    expect(taskOccurrences(s, '2028-02-01', '2028-02-29').map((o) => o.dueOn)).toEqual(['2028-02-29']);
  });

  it('includes both ends of the window and nothing outside it', () => {
    const s = { frequency: 'monthly', dueDay: 11, dueMonthOffset: 1 } as const;
    expect(taskOccurrences(s, '2026-12-12', '2027-01-10')).toEqual([]);
    expect(taskOccurrences(s, '2026-12-11', '2026-12-11')).toHaveLength(1);
  });

  it('always finds a next occurrence, whatever the settings', () => {
    for (const frequency of ['monthly', 'quarterly', 'yearly'] as const) {
      for (let dueMonthOffset = 0; dueMonthOffset <= 12; dueMonthOffset += 1) {
        for (const from of ['2026-01-31', '2026-03-31', '2026-04-01', '2026-12-31', '2028-02-29']) {
          expect(nextTaskOccurrence({ frequency, dueDay: 1, dueMonthOffset }, from).dueOn >= from).toBe(true);
        }
      }
    }
  });
});
