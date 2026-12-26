import { describe, expect, it } from 'vitest';

import { barcodeBars } from './barcode-text.js';
import { barcodeSettingsBody, priceWithGst } from './barcodes.js';
import { freeByOffer, freeShare, lineRateInUnit, stockQuantityOf } from './line-units.js';

const offer = { schemeBuyQuantity: '10', schemeFreeQuantity: '1' };

describe('a line in a second unit with free goods', () => {
  it('moves charged and free goods, in the item\'s own unit', () => {
    expect(stockQuantityOf({ quantity: '10', freeQuantity: '1', unitFactor: '12' }).toString()).toBe('132');
    expect(stockQuantityOf({ quantity: '2.5' }).toString()).toBe('2.5');
  });
  it('keeps the price of the same goods when the unit changes, there and back', () => {
    expect(lineRateInUnit('10', '1', '12')).toBe('120');
    expect(lineRateInUnit('120', '12', '1')).toBe('10');
  });
});

describe('buy 10, get 1', () => {
  it('gives one for each full ten', () => {
    expect(['9', '10', '19', '35'].map((q) => freeByOffer(offer, q))).toEqual(['0', '1', '1', '3']);
  });
  it('in boxes gives only whole boxes', () => {
    expect(freeByOffer(offer, '10', '12')).toBe('1');
    expect(freeByOffer(offer, '1', '12')).toBe('0');
  });
  it('sends all that is left with the last of the charged goods', () => {
    const line = { quantity: '30.0000', freeQuantity: '3.0000' };
    expect(freeShare(line, '15', { quantity: '30', free: '3' })).toBe('1.0000');
    expect(freeShare(line, '15', { quantity: '15', free: '2' })).toBe('2.0000');
  });
});

describe('bars', () => {
  it('draws a 13-digit number with a right check digit as EAN-13, anything else as Code 128', () => {
    // The published example of the standard: 4006381333931.
    expect(barcodeBars('4006381333931')?.bits).toBe('10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101');
    expect(barcodeBars('4006381333930')?.bits.startsWith('1101')).toBe(true);
  });
});

describe('the weighing scale settings', () => {
  const ok = { scaleEnabled: true, scalePrefix: '21', itemDigits: 5, valueDigits: 5, valueKind: 'weight', valueDecimals: 3, version: 1 };
  it('must add up to 12 digits and may not use 29, which is ours', () => {
    expect(barcodeSettingsBody.safeParse(ok).success).toBe(true);
    expect(barcodeSettingsBody.safeParse({ ...ok, valueDigits: 6 }).success).toBe(false);
    expect(barcodeSettingsBody.safeParse({ ...ok, scalePrefix: '29' }).success).toBe(false);
  });
});

it('a label shows the price with GST and cess in it', () => {
  expect(priceWithGst({ saleRate: '100.0000' }, { rate: '18', cessRate: '2' }).toString()).toBe('120');
  expect(priceWithGst({ saleRate: '99.5' }, undefined).toString()).toBe('99.5');
});
