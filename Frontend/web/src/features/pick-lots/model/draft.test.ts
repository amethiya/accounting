import { describe, expect, it } from 'vitest';

import { isMoreThan, lotsFromRows, splitSerials } from './draft.js';

const row = (code: string, quantity: string, expiryOn = '') => ({ code, quantity, expiryOn });

describe('batches typed on a line', () => {
  it('ignores an empty row and keeps the expiry date only where there is one', () => {
    expect(lotsFromRows([row(' B1 ', '2', '2027-01-31'), row('B2', '1'), row('', '')], { tracksExpiry: false, limit: '5' })).toEqual({
      problem: null,
      lots: [{ code: 'B1', quantity: '2', expiryOn: '2027-01-31' }, { code: 'B2', quantity: '1' }],
    });
  });

  it.each([
    ['a row without a number', [row('', '2')], 'code'],
    ['a row without a quantity', [row('B1', '')], 'quantity'],
    ['a quantity of nothing', [row('B1', '0')], 'quantity'],
    ['a missing expiry date', [row('B1', '1')], 'expiry'],
    ['the same batch twice, whatever the capitals', [row('B1', '1', '2027-01-01'), row('b1', '1', '2027-01-01')], 'twice'],
    ['more than the line', [row('B1', '6', '2027-01-01')], 'tooMany'],
  ])('refuses %s', (_name, rows, problem) => {
    expect(lotsFromRows(rows, { tracksExpiry: true, limit: '5' }).problem).toBe(problem);
  });

  it('adds fractions exactly', () => {
    expect(isMoreThan([{ code: 'a', quantity: '0.1' }, { code: 'b', quantity: '0.2' }], '0.3')).toBe(false);
    expect(isMoreThan([{ code: 'a', quantity: '0.1' }, { code: 'b', quantity: '0.2001' }], '0.3')).toBe(true);
  });

  it('reads pasted serial numbers, one per line or with commas, each once', () => {
    expect(splitSerials('SN1\n SN2 \n\nsn1, SN3')).toEqual(['sn1', 'SN2', 'SN3']);
  });
});
