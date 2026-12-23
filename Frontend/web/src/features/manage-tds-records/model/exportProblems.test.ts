import { expect, it } from 'vitest';

import { exportProblems } from './exportProblems.js';
import { tdsSummaryFixture } from '../../../shared/testing/tdsFixtures.js';

it('has nothing to say about a finished quarter', () => {
  expect(exportProblems(tdsSummaryFixture())).toEqual([]);
});

it('lists only what is missing, with how many', () => {
  const [first, ...rest] = tdsSummaryFixture().months;
  const s = tdsSummaryFixture({ tanMissing: true, pendingCount: 2, missingPanCount: 1, months: [{ ...first!, owed: '100.00' }, ...rest] });
  expect(exportProblems(s).map((p) => [p.key, p.count])).toEqual([['tan', 1], ['pending', 2], ['owed', 1], ['pan', 1]]);
});
