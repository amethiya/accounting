import { describe, expect, it } from 'vitest';

import { foreignOpen, foreignTax, inrPrice, revalue, settle } from './multicurrency.rules.js';

const invoice = { kind: 'invoice' as const, foreignTotal: '1000.00', inrTotal: '83000.00', inrOpen: '83000.00' };

describe('foreign currency arithmetic', () => {
  it('prices a line in rupees and GST in the other currency', () => {
    expect(inrPrice('10.25', '83.123456')).toBe('852.0154');
    expect(foreignTax('14940', '83')).toBe('180.00');
  });

  it('keeps the open amount of both currencies in step', () => {
    expect(foreignOpen(invoice)).toBe('1000.00');
    expect(foreignOpen({ ...invoice, inrOpen: '20750.00' })).toBe('250.00');
    expect(foreignOpen({ ...invoice, inrOpen: '0.00' })).toBe('0.00');
    expect(foreignOpen({ ...invoice, inrOpen: '-10.00' })).toBe('0.00');
  });

  it('gains on an invoice when the rate rises and loses on a bill', () => {
    expect(settle(invoice, '400.00', '85')).toEqual({ inr: '34000.00', booked: '33200.00', gain: '800.00' });
    expect(settle({ ...invoice, kind: 'bill' }, '400.00', '85')).toEqual({ inr: '34000.00', booked: '33200.00', gain: '-800.00' });
    expect(settle(invoice, '1000.00', '80').gain).toBe('-3000.00');
  });

  it('leaves no paisa behind over uneven part payments', () => {
    let open = '100.01';
    const doc = { kind: 'invoice' as const, foreignTotal: '1.20', inrTotal: '100.01' };
    for (const part of ['0.40', '0.40']) open = (Number(open) - Number(settle({ ...doc, inrOpen: open }, part, '84').booked)).toFixed(2);
    expect(foreignOpen({ ...doc, inrOpen: open })).toBe('0.40');
    expect(settle({ ...doc, inrOpen: open }, '0.40', '84').booked).toBe(open);
  });

  it('values what is unpaid at another rate', () => {
    expect(revalue({ kind: 'invoice', foreignOpen: '600.00', inrOpen: '49800.00' }, '84.5')).toEqual({ inr: '50700.00', gain: '900.00' });
    expect(revalue({ kind: 'bill', foreignOpen: '600.00', inrOpen: '49800.00' }, '84.5').gain).toBe('-900.00');
  });
});
