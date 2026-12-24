import { describe, expect, it } from 'vitest';

import { depreciationDue, deriveWdvRate, lifeEnd, taxBlock, type AssetForDepreciation } from './fixed-assets.compute.js';

const base: AssetForDepreciation = {
  putToUseDate: '2025-04-01',
  cost: '100000.00',
  residualValue: '5000.00',
  method: 'slm',
  lifeYears: '5',
  wdvRate: null,
  accumulated: '0',
  chargedUpTo: null,
  accumulatedBeforeYear: '0',
};
const amount = (a: Partial<AssetForDepreciation>, to: string) => depreciationDue({ ...base, ...a }, to, 4)?.amount.toFixed(2) ?? null;

describe('straight line', () => {
  it('charges by days of the life', () => {
    expect(lifeEnd('2025-04-01', '5')).toBe('2030-03-31');
    // 95,000 x 365 / 1,826 days
    expect(amount({}, '2026-03-31')).toBe('18989.59');
  });
  it('takes exactly what is left at the end of the life and then stops', () => {
    expect(amount({ accumulated: '76000.00', chargedUpTo: '2029-03-31' }, '2031-03-31')).toBe('19000.00');
    expect(amount({ accumulated: '95000.00', chargedUpTo: '2030-03-31' }, '2031-03-31')).toBeNull();
  });
  it('charges nothing for days already charged or before use', () => {
    expect(amount({ chargedUpTo: '2026-03-31', accumulated: '18989.59' }, '2026-03-31')).toBeNull();
    expect(amount({}, '2025-03-31')).toBeNull();
  });
});

describe('written down value', () => {
  const wdv = { method: 'wdv' as const, wdvRate: '40' };
  it('uses the value at the start of each year', () => {
    expect(amount(wdv, '2026-03-31')).toBe('40000.00');
    // 40,000 then 40 % of 60,000
    expect(amount(wdv, '2027-03-31')).toBe('64000.00');
  });
  it('gives the same yearly total in two halves as in one', () => {
    const first = Number(amount(wdv, '2025-09-30'));
    const second = Number(amount({ ...wdv, accumulated: first.toFixed(2), chargedUpTo: '2025-09-30' }, '2026-03-31'));
    expect((first + second).toFixed(2)).toBe('40000.00');
  });
  it('never goes below the residual value', () => {
    expect(amount({ ...wdv, accumulated: '94000.00', accumulatedBeforeYear: '94000.00', chargedUpTo: '2028-03-31' }, '2029-03-31')).toBe('1000.00');
  });
  it('derives the rate from life and residual value', () => {
    expect(deriveWdvRate('100000', '5000', '5')).toBe('45.0720');
  });
});

describe('income-tax block', () => {
  const run = (over: Partial<Parameters<typeof taxBlock>[0]>) =>
    taxBlock({ opening: '100000', additions: [], saleProceeds: '0', fyEnd: '2026-03-31', rate: '15', ...over });
  it('gives half the rate to additions used under 180 days', () => {
    const r = run({ additions: [{ putToUseDate: '2025-10-03', cost: '50000' }, { putToUseDate: '2025-10-04', cost: '20000' }] });
    expect(r.additionsFull.toFixed()).toBe('50000');
    expect(r.additionsHalf.toFixed()).toBe('20000');
    expect(r.depreciation.toFixed(2)).toBe('24000.00');
    expect(r.closing.toFixed(2)).toBe('146000.00');
  });
  it('treats sale money above the block as capital gain and gives no depreciation', () => {
    const r = run({ saleProceeds: '130000' });
    expect([r.depreciation.toFixed(2), r.closing.toFixed(2), r.excess.toFixed(2)]).toEqual(['0.00', '0.00', '30000.00']);
  });
});
