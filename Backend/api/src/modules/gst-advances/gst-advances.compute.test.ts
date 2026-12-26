import { describe, expect, it } from 'vitest';

import { addAmounts, shareOf, splitAdvance, taxOf } from './gst-advances.compute.js';

const home = { supplierStateCode: '27', cessRate: '0', taxRate: '18' };
describe('the tax inside an advance', () => {
  it('is worked out backwards, half and half inside the state', () => {
    expect(splitAdvance({ ...home, gross: '11800', placeOfSupply: '27' })).toEqual({ regime: 'intra', gross: '11800.00', taxable: '10000.00', igst: '0.00', cgst: '900.00', sgst: '900.00', cess: '0.00' });
  });
  it('is IGST for another state', () => {
    const a = splitAdvance({ ...home, gross: '1000', placeOfSupply: '29' });
    expect(a).toMatchObject({ regime: 'inter', taxable: '847.46', igst: '152.54' });
    expect(taxOf(a)).toBe('152.54');
  });
  it('is shared out so that the last invoice takes the odd paisa', () => {
    const advance = splitAdvance({ ...home, gross: '1000', placeOfSupply: '29' });
    let left = { ...advance };
    const first = shareOf(advance, left, '333.33');
    left = { ...addAmounts(left, first, -1), regime: 'inter' };
    const second = shareOf(advance, left, '333.33');
    left = { ...addAmounts(left, second, -1), regime: 'inter' };
    const last = shareOf(advance, left, '333.34');
    expect([first.igst, second.igst, last.igst]).toEqual(['50.85', '50.85', '50.84']);
    expect(addAmounts(left, last, -1)).toEqual({ gross: '0.00', taxable: '0.00', igst: '0.00', cgst: '0.00', sgst: '0.00', cess: '0.00' });
  });
});
