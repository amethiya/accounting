import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';

import { equalShares, splitAmount, transferTargetFor } from './accounting.year-end.target.js';

const share = (ledgerName: string, sharePercent: string) => ({ ledgerId: `id-${ledgerName}`, ledgerName, sharePercent });
const amounts = (total: string, shares: ReturnType<typeof share>[]) => splitAmount(new Decimal(total), shares).map((s) => s.amount.toFixed(2));

describe('transferTargetFor: where the profit goes by type of business', () => {
  it.each([
    [null, null],
    ['proprietorship', 'capital_single'],
    ['partnership', 'capital_split'],
    ['llp', 'reserves'],
    ['private_limited', 'reserves'],
    ['public_limited', 'reserves'],
  ] as const)('%s -> %s', (entityType, mode) => {
    expect(transferTargetFor(entityType)).toBe(mode);
  });
});

describe('equalShares', () => {
  it('always totals 100.00, with the remainder on the first partner', () => {
    expect(equalShares([]).length).toBe(0);
    expect(equalShares([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]).map((s) => s.sharePercent)).toEqual(['33.34', '33.33', '33.33']);
  });
});

describe('splitAmount: the lines add up to the profit exactly', () => {
  it('puts the rounding difference on the largest share', () => {
    expect(amounts('100.01', [share('A', '33.33'), share('B', '33.34'), share('C', '33.33')])).toEqual(['33.33', '33.35', '33.33']);
  });

  it('breaks a tie by ledger name', () => {
    expect(amounts('0.01', [share('Zoya', '50.00'), share('Amit', '50.00')])).toEqual(['0.01', '0.00']);
    expect(amounts('0.03', [share('Zoya', '50.00'), share('Amit', '50.00')])).toEqual(['0.02', '0.01']);
  });

  it('never makes a share negative, even for a few paise over many partners', () => {
    const many = equalShares(Array.from({ length: 40 }, (_, i) => ({ id: String(i), name: `P${String(i).padStart(2, '0')}` })));
    const split = splitAmount(new Decimal('0.50'), many);
    expect(split.every((s) => !s.amount.isNegative())).toBe(true);
    expect(split.reduce((sum, s) => sum.plus(s.amount), new Decimal(0)).toFixed(2)).toBe('0.50');
  });

  it('returns nothing without shares', () => {
    expect(amounts('10.00', [])).toEqual([]);
  });
});
