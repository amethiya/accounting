import { describe, expect, it } from 'vitest';

import { rangePreset, shiftMonths } from './calendarDates.js';

describe('rangePreset', () => {
  it.each([
    ['thisMonth', '2026-12-23', { from: '2026-12-01', to: '2026-12-31' }],
    ['lastMonth', '2026-01-10', { from: '2025-12-01', to: '2025-12-31' }],
    ['thisQuarter', '2026-12-23', { from: '2026-10-01', to: '2026-12-31' }],
    ['thisQuarter', '2027-02-02', { from: '2027-01-01', to: '2027-03-31' }],
    ['thisYear', '2027-02-02', { from: '2026-04-01', to: '2027-03-31' }],
    ['lastYear', '2026-12-23', { from: '2025-04-01', to: '2026-03-31' }],
  ] as const)('%s on %s follows the April financial year', (preset, today, want) => {
    expect(rangePreset(preset, today)).toEqual(want);
  });
  it('follows a January year when the company has one', () => {
    expect(rangePreset('thisYear', '2026-02-02', 1)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });
});

it('keeps to the last day when the next month is shorter', () => {
  expect(shiftMonths('2026-01-31', 1)).toBe('2026-02-28');
});
