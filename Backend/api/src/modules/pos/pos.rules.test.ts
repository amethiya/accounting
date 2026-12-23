import { describe, expect, it } from 'vitest';

import { belowLimit, settleTenders, type TenderInput } from './pos.rules.js';

const pay = (method: TenderInput['method'], amount: string): TenderInput => ({ method, amount, reference: null });

describe('settleTenders', () => {
  it('gives change from cash only', () => {
    expect(settleTenders('470.00', [pay('cash', '500')], false)).toEqual({ tenders: [pay('cash', '470.00')], cashReceived: '500.00', change: '30.00', onAccount: '0.00' });
    expect(settleTenders('470.00', [pay('upi', '400'), pay('cash', '100')], false)).toMatchObject({ tenders: [pay('cash', '70.00'), pay('upi', '400')], change: '30.00' });
  });
  it('refuses card and UPI above the total, and a short payment', () => {
    expect(() => settleTenders('100', [pay('card', '60'), pay('upi', '41')], false)).toThrow(expect.objectContaining({ reason: 'POS_PAYMENT_OVER' }));
    expect(() => settleTenders('100', [pay('cash', '99.99')], false)).toThrow(expect.objectContaining({ reason: 'POS_PAYMENT_SHORT', params: { amount: '0.01' } }));
  });
  it('leaves the rest on account when the customer pays later', () => {
    expect(settleTenders('100', [pay('cash', '40')], true)).toMatchObject({ onAccount: '60.00', change: '0.00' });
    expect(settleTenders('100', [], true)).toEqual({ tenders: [], cashReceived: null, change: '0.00', onAccount: '100.00' });
  });
  it('returns all the cash when the others already cover the total', () => {
    expect(settleTenders('100', [pay('card', '100'), pay('cash', '50')], false)).toMatchObject({ tenders: [pay('card', '100')], change: '50.00' });
  });
});

describe('belowLimit', () => {
  it('counts a lower price and a discount together', () => {
    expect(belowLimit('100', '100', '10', '10')).toBe(false);
    expect(belowLimit('100', '100', '10.01', '10')).toBe(true);
    expect(belowLimit('100', '95', '6', '10')).toBe(true);
    expect(belowLimit('100', '89', null, '10')).toBe(true);
  });
  it('has nothing to compare without a limit or a list price', () => {
    expect(belowLimit('100', '1', '99', null)).toBe(false);
    expect(belowLimit('0', '1', '99', '5')).toBe(false);
  });
});
