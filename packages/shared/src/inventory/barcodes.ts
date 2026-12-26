import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { itemResponse } from '../masters/items.js';
import { VALIDATION_CODES } from '../validation-codes.js';

export const scaleValueKind = z.enum(['weight', 'price']);
export type ScaleValueKind = z.infer<typeof scaleValueKind>;

const digits = z.number().int().min(3, VALIDATION_CODES.TOO_SMALL).max(7, VALIDATION_CODES.TOO_LARGE);
const settingsFields = {
  scaleEnabled: z.boolean(),
  /** 2, or 20 to 28. 29 is kept for the numbers the app gives out itself. */
  scalePrefix: z.string().trim().regex(/^2[0-8]?$/, VALIDATION_CODES.FORMAT_INVALID),
  itemDigits: digits,
  valueDigits: digits,
  valueKind: scaleValueKind,
  valueDecimals: z.number().int().min(0, VALIDATION_CODES.TOO_SMALL).max(4, VALIDATION_CODES.TOO_LARGE),
};

export const barcodeSettings = z.object({ ...settingsFields, version: z.number().int() });
export type BarcodeSettings = z.infer<typeof barcodeSettings>;
export const barcodeSettingsBody = z
  .object({ ...settingsFields, version: z.number().int().min(0) })
  .strict()
  .superRefine((v, ctx) => {
    // The label has 13 digits: these three parts and one check digit.
    if (v.scalePrefix.length + v.itemDigits + v.valueDigits !== 12) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['valueDigits'], message: VALIDATION_CODES.SCALE_DIGITS_TOTAL });
  });
export type BarcodeSettingsBody = z.infer<typeof barcodeSettingsBody>;

export const barcodeLookupQuery = z.object({ code: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(60, VALIDATION_CODES.TOO_LONG) });
export type BarcodeLookupQuery = z.infer<typeof barcodeLookupQuery>;
export const barcodeLookup = z.object({
  /** `piece` = the item's own barcode, `box` = its second unit's, `scale` = a label from the weighing scale. */
  kind: z.enum(['piece', 'box', 'scale']),
  item: itemResponse,
  unit: z.string(),
  unitFactor: z.string(),
  /** How much one scan adds, in `unit`. */
  quantity: z.string(),
});
export type BarcodeLookup = z.infer<typeof barcodeLookup>;

/** Gives a number to items that have none. */
export const barcodeNumbersBody = z.object({ itemIds: z.array(z.string().uuid()).min(1, VALIDATION_CODES.TOO_FEW).max(200, VALIDATION_CODES.TOO_MANY) }).strict();
export type BarcodeNumbersBody = z.infer<typeof barcodeNumbersBody>;
export const barcodeNumbers = z.object({ items: z.array(z.object({ id: z.string().uuid(), barcode: z.string() })) });
export type BarcodeNumbers = z.infer<typeof barcodeNumbers>;

/** What a shopper pays for one unit: an item's sale rate with its GST and cess in. Scales and labels show this price. */
export function priceWithGst(item: { saleRate: string }, rate: { rate: string; cessRate: string } | undefined): Decimal {
  return new Decimal(item.saleRate).times(new Decimal(rate?.rate ?? 0).plus(rate?.cessRate ?? 0).div(100).plus(1));
}
