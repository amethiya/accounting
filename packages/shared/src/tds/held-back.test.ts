import { describe, expect, it } from 'vitest';

import { heldBackRate, setTdsHeldProofBody } from './held-back.js';

const RATES = ['0.1000', '1.0000', '2.0000', '10.0000'];

describe('heldBackRate', () => {
  it('names the rate that explains a short payment, within one rupee', () => {
    expect(heldBackRate('1000.00', '10000.00', RATES)).toBe('10.0000');
    expect(heldBackRate('201.00', '10000.00', RATES)).toBe('2.0000');
    expect(heldBackRate('202.01', '10000.00', RATES)).toBeNull();
  });
  it('ignores paise and unexplained amounts', () => {
    expect(heldBackRate('0.50', '500.00', RATES)).toBeNull();
    expect(heldBackRate('3333.00', '10000.00', RATES)).toBeNull();
  });
});

describe('proof', () => {
  it('checks the customer TAN and puts it in capitals', () => {
    const body = { certificateNumber: null, certificateDate: null, inTaxStatement: false };
    expect(setTdsHeldProofBody.parse({ ...body, customerTan: 'muma12345b' }).customerTan).toBe('MUMA12345B');
    expect(setTdsHeldProofBody.safeParse({ ...body, customerTan: 'MUMA1234' }).success).toBe(false);
  });
});
