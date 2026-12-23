import { describe, expect, it } from 'vitest';

import { shareAmounts, shareTotal, sharesProblem, splitEqually } from './shares.js';
import type { ShareDraft } from './shares.js';

const draft = (ledgerId: string | null, sharePercent: string): ShareDraft => ({ ledgerId, sharePercent });
const nameOf = (id: string | null) => id ?? '';

describe('partner shares', () => {
  it('splits equally to exactly 100, with the remainder on the first line', () => {
    const shares = splitEqually([draft('a', ''), draft('b', ''), draft('c', '')]);
    expect(shares.map((s) => s.sharePercent)).toEqual(['33.34', '33.33', '33.33']);
    expect(shareTotal(shares)).toBe('100.00');
  });

  // The same cases as the server's accounting.year-end.target.test.ts, so the preview and the posted journal agree.
  it('rounds like the server: half-up, with the difference on the largest share', () => {
    expect(shareAmounts('100.01', [draft('A', '33.33'), draft('B', '33.34'), draft('C', '33.33')], nameOf)).toEqual(['33.33', '33.35', '33.33']);
    expect(shareAmounts('0.01', [draft('Zoya', '50.00'), draft('Amit', '50.00')], nameOf)).toEqual(['0.01', '0.00']);
    expect(shareAmounts('-0.03', [draft('Zoya', '50.00'), draft('Amit', '50.00')], nameOf)).toEqual(['0.02', '0.01']);
  });

  it('keeps precision on amounts a JavaScript number cannot hold', () => {
    expect(shareAmounts('90071992547409931.55', [draft('A', '100.00')], nameOf)).toEqual(['90071992547409931.55']);
  });

  it.each([
    ['empty', []],
    ['ledger', [draft(null, '100.00')]],
    ['duplicate', [draft('a', '50.00'), draft('a', '50.00')]],
    ['zero', [draft('a', '100.00'), draft('b', '0')]],
    ['total', [draft('a', '60.00'), draft('b', '30.00')]],
    [null, [draft('a', '60.00'), draft('b', '40')]],
  ] as [string | null, ShareDraft[]][])('names the first problem: %s', (problem, shares) => {
    expect(sharesProblem(shares)).toBe(problem);
  });
});
