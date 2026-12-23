import { describe, expect, it } from 'vitest';

import { fxLineAmount, fxPreview } from './amounts.js';

describe('foreign document amounts', () => {
  it('takes the discount off a line and rounds half up', () => {
    expect(fxLineAmount({ quantity: '3', rate: '10.25', discountPercent: '10' })).toBe('27.68');
    expect(fxLineAmount({ quantity: '3', rate: '10.25', discountPercent: null })).toBe('30.75');
  });
  it('adds up a half-filled form', () => {
    const line = { quantity: '2', rate: '50', discountPercent: '' };
    expect(fxPreview([line, { ...line, rate: '' }, { ...line, quantity: '1.' }], '83.5')).toEqual({ foreign: '100.00', inr: '8350.00' });
    expect(fxPreview([line], '')).toEqual({ foreign: '100.00', inr: '0.00' });
  });
});
