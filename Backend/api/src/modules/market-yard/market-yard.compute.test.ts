import { describe, expect, it } from 'vitest';

import { chargeAmount, goodsValue } from './market-yard.compute.js';

describe('market yard sums', () => {
  it('prices a weight at a rate for so many kilograms', () => {
    expect(goodsValue('3010', '2400', 100).toFixed(2)).toBe('72240.00');
    expect(goodsValue('33.3', '500', 20).toFixed(2)).toBe('832.50');
  });
  it('works out each kind of charge', () => {
    const load = { bags: 7, weight: '333', goods: '1234.55' };
    expect(chargeAmount('percent', '1.5', load).toFixed(2)).toBe('18.52');
    expect(chargeAmount('per_bag', '2.25', load).toFixed(2)).toBe('15.75');
    expect(chargeAmount('per_quintal', '3', load).toFixed(2)).toBe('9.99');
    expect(chargeAmount('fixed', '50', load).toFixed(2)).toBe('50.00');
  });
});
