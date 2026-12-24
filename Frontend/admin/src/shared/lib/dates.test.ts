import { describe, expect, it } from 'vitest';

import { formatDate } from './dates.js';

describe('formatDate', () => {
  it('formats an ISO date as DD-MM-YYYY', () => {
    expect(formatDate('2026-08-23')).toBe('23-08-2026');
  });

  it('zero-pads single-digit day and month', () => {
    expect(formatDate('2026-01-05')).toBe('05-01-2026');
  });
});
