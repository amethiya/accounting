import { describe, expect, it } from 'vitest';

import { BUSINESS_WIDGET_KEYS, DEFAULT_DASHBOARD_LAYOUT, PRACTICE_WIDGET_KEYS, resolveDashboardLayout } from './layout.js';

describe('resolveDashboardLayout', () => {
  const standard = [
    { key: 'a', shown: true },
    { key: 'b', shown: false },
    { key: 'c', shown: true },
  ];

  it('is the standard one until something is saved', () => {
    expect(resolveDashboardLayout(standard, [])).toEqual(standard);
  });

  it('follows the saved order, adds cards that are new since, and drops cards that are gone', () => {
    expect(resolveDashboardLayout(standard, [{ key: 'c', shown: false }, { key: 'gone', shown: true }, { key: 'a', shown: true }])).toEqual([
      { key: 'c', shown: false },
      { key: 'a', shown: true },
      { key: 'b', shown: false },
    ]);
  });

  it('has a standard place for every card', () => {
    expect(DEFAULT_DASHBOARD_LAYOUT.business.map((w) => w.key).sort()).toEqual([...BUSINESS_WIDGET_KEYS].sort());
    expect(DEFAULT_DASHBOARD_LAYOUT.practice.map((w) => w.key).sort()).toEqual([...PRACTICE_WIDGET_KEYS].sort());
  });
});
