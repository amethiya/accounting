import { describe, expect, it } from 'vitest';

import { emailInvoiceShareBody, whatsappNumberOf, whatsappUrl } from './share.js';
import { UPI_ID_PATTERN, buildUpiUri } from './upi.js';

describe('buildUpiUri', () => {
  const input = { upiId: 'demo.shop@okbank', payeeName: 'Rao & Sons', amount: '1344', invoiceNumber: 'INV/26-27/00002' };

  it('asks for exactly the amount due, with every value escaped', () => {
    expect(buildUpiUri(input)).toBe('upi://pay?pa=demo.shop@okbank&pn=Rao%20%26%20Sons&tn=Invoice%20INV%2F26-27%2F00002&am=1344.00&cu=INR');
  });

  it('gives no code when nothing is due or the UPI ID is not one', () => {
    expect(buildUpiUri({ ...input, amount: '0.00' })).toBeNull();
    expect(buildUpiUri({ ...input, amount: '-5.00' })).toBeNull();
    expect(buildUpiUri({ ...input, upiId: 'shop@bank&am=1' })).toBeNull();
  });

  it('refuses text that is not a UPI ID', () => {
    for (const bad of ['shop', 'shop@', '@bank', 'a shop@bank', 'shop@bank.com']) expect(UPI_ID_PATTERN.test(bad)).toBe(false);
  });
});

describe('whatsappNumberOf', () => {
  it.each([
    ['98765 43210', '919876543210'],
    ['098765-43210', '919876543210'],
    ['+91 98765 43210', '919876543210'],
    ['0091 9876543210', '919876543210'],
    ['+971 50 123 4567', '971501234567'],
  ])('reads %s', (typed, number) => expect(whatsappNumberOf(typed)).toBe(number));

  it.each([null, '', '022 2345 6789', '12345', '98200 11111 / 98200 22222', 'call me'])('refuses %s', (typed) => expect(whatsappNumberOf(typed)).toBeNull());
});

it('fills in the WhatsApp text, and lets the user pick the contact without a number', () => {
  expect(whatsappUrl('919876543210', 'A & B\nhttps://x.test/#token=1')).toBe('https://wa.me/919876543210?text=A%20%26%20B%0Ahttps%3A%2F%2Fx.test%2F%23token%3D1');
  expect(whatsappUrl(null, 'Hi')).toBe('https://wa.me/?text=Hi');
});

it('sends one email to an address typed twice', () => {
  expect(emailInvoiceShareBody.parse({ to: ['A@x.test', 'a@x.test'], subject: 's', message: 'm' }).to).toEqual(['a@x.test']);
});
