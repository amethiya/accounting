import { expect, it } from 'vitest';

import { shiftMonths } from './calendarDates.js';

it('keeps to the last day when the next month is shorter', () => {
  expect(shiftMonths('2026-01-31', 1)).toBe('2026-02-28');
});
