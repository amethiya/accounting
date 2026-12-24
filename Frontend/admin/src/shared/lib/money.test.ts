import { describe, expect, it } from 'vitest';

import { formatMoney } from './money.js';

describe('formatMoney', () => {
  it('formats a plain amount with Indian grouping', () => {
    expect(formatMoney('1250.00')).toBe('₹1,250.00');
  });

  it('formats a large amount with lakh/crore grouping', () => {
    expect(formatMoney('12345678.90')).toBe('₹1,23,45,678.90');
  });

  it('pads a missing or single-digit fraction to two digits', () => {
    expect(formatMoney('500')).toBe('₹500.00');
    expect(formatMoney('500.5')).toBe('₹500.50');
  });

  it('handles amounts under 1,000 without a separator', () => {
    expect(formatMoney('42.00')).toBe('₹42.00');
  });

  it('never loses precision by converting to a JS number', () => {
    // One past Number.MAX_SAFE_INTEGER — if this were ever passed through
    // Number() or parseFloat(), a trailing digit could round away silently.
    expect(formatMoney('9007199254740993.00')).toBe('₹9,00,71,99,25,47,40,993.00');
  });

  it('rejects a non-string input at the type level and a malformed string at runtime', () => {
    expect(() => formatMoney('not-a-number')).toThrow();
  });
});
