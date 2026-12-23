import { describe, expect, it } from 'vitest';

import { scanToPayOf } from './sales.scan-to-pay.js';

describe('scanToPayOf', () => {
  const input = { upiId: 'demo.shop@okbank', payeeName: 'Demo Company', amount: '1344.00', number: 'INV/26-27/00002' };

  it('draws a code for the amount due, as an image that needs no request', async () => {
    const pay = await scanToPayOf(input);
    expect(pay).toMatchObject({ upiId: input.upiId, amount: '1344.00' });
    expect(pay!.uri).toContain('am=1344.00');
    expect(pay!.qr.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(Buffer.from(pay!.qr.split(',')[1]!, 'base64').toString('utf8')).toContain('<svg');
  });

  it('draws nothing without a UPI ID, a number or an amount', async () => {
    expect(await scanToPayOf({ ...input, upiId: null })).toBeNull();
    expect(await scanToPayOf({ ...input, number: null })).toBeNull();
    expect(await scanToPayOf({ ...input, amount: '0.00' })).toBeNull();
  });
});
