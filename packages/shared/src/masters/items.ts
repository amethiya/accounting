import { z } from 'zod';

import { masterBaseFields, masterListQuery, unsignedRateString } from './common.js';
import { itemTracking } from '../inventory/tracking.js';
import { VALIDATION_CODES } from '../validation-codes.js';

export const itemType = z.enum(['goods', 'service']);
export type ItemType = z.infer<typeof itemType>;

export const listItemsQuery = masterListQuery.extend({
  itemType: itemType.optional(),
  taxRateId: z.string().uuid().optional(),
  groupId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
});
export type ListItemsQuery = z.infer<typeof listItemsQuery>;

const itemFields = {
  ...masterBaseFields,
  name: z.string(),
  code: z.string().nullable(),
  itemType,
  unit: z.string(),
  hsnCode: z.string().nullable(),
  /**
   * A foreign key, never a denormalised number (HANDOFF §9.5) — resolved to
   * the actual `tax_rates` row by `GET /masters/items/:id`'s caller if the
   * rate value itself is needed; T-0303/T-0304 snapshot the resolved rate
   * onto the voucher/invoice line at posting time.
   */
  taxRateId: z.string().uuid().nullable(),
  openingStock: unsignedRateString,
  reorderLevel: unsignedRateString,
  /** How its units are told apart in stock: not at all, by batch, or one by one with a serial number. Goods only. */
  tracking: itemTracking,
  /** Its batches or units carry an expiry date, which must then be typed when they come in. */
  tracksExpiry: z.boolean(),
  /** A short name to find it by, next to the full name. */
  alias: z.string().nullable(),
  /** The number printed as bars on one unit. */
  barcode: z.string().nullable(),
  /** Goes on every new line of this item. */
  description: z.string().nullable(),
  groupId: z.string().uuid().nullable(),
  groupName: z.string().nullable(),
  categoryId: z.string().uuid().nullable(),
  categoryName: z.string().nullable(),
  /** Zero: no upper limit. */
  maxStock: unsignedRateString,
  /** A second, bigger unit it is also bought or sold in; one of it holds `altUnitFactor` of `unit`. Both or neither. */
  altUnit: z.string().nullable(),
  altUnitFactor: z.string().nullable(),
  /** The bars on one `altUnit`, a box for example. */
  altBarcode: z.string().nullable(),
  /** "Buy this many, get that many free", in `unit`. Both or neither. */
  schemeBuyQuantity: z.string().nullable(),
  schemeFreeQuantity: z.string().nullable(),
};

/** The full row as stored: server-internal (services, guards). Never sent to a client as is. */
export const itemRecord = z.object({
  ...itemFields,
  saleRate: unsignedRateString,
  purchaseRate: unsignedRateString,
  openingStockRate: unsignedRateString,
});
export type ItemRecord = z.infer<typeof itemRecord>;

/**
 * What the API sends (T-1209 D2, HANDOFF §5.3). A rate the caller may not see is
 * `null`, never a zero, so "hidden" and "free" cannot be confused. `ratesVisible`
 * says which of the two groups the caller may see (and set).
 */
export const itemResponse = z.object({
  ...itemFields,
  saleRate: unsignedRateString.nullable(),
  purchaseRate: unsignedRateString.nullable(),
  openingStockRate: unsignedRateString.nullable(),
  ratesVisible: z.object({ cost: z.boolean(), sale: z.boolean() }),
});
export type ItemResponse = z.infer<typeof itemResponse>;

/** Free text, uppercased/trimmed, capped at 12 chars — see `items.unit`'s doc comment in db/schema/masters.ts (open question #36). */
const unitField = z
  .string()
  .trim()
  .min(1)
  .max(12)
  .regex(/\p{L}/u, VALIDATION_CODES.UNIT_INVALID)
  .transform((value) => value.toUpperCase());

/** An HSN code as the government lists them: 4, 6 or 8 digits. */
const itemHsnCode = z.string().trim().min(1).regex(/^(\d{4}|\d{6}|\d{8})$/, VALIDATION_CODES.HSN_LENGTH_INVALID);

/** A SAC, the code for services: 4 or 6 digits starting with 99. */
export const isSacCode = (code: string): boolean => /^99(\d{2}|\d{4})$/.test(code);

export const BARCODE_PATTERN = /^[\x21-\x7e]+( [\x21-\x7e]+)*$/;
const barcodeField = z.string().trim().min(1).max(48).regex(BARCODE_PATTERN, VALIDATION_CODES.BARCODE_INVALID);

/** How many small units one big unit holds: more than zero, up to 6 decimals. */
export const unitFactorString = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,6})?$/, VALIDATION_CODES.RATE_FORMAT_INVALID)
  .refine((v) => /[1-9]/.test(v), VALIDATION_CODES.NOT_POSITIVE);

const positiveRate = unsignedRateString.refine((v) => /[1-9]/.test(v), VALIDATION_CODES.NOT_POSITIVE);

/** What came with groups, barcodes, second units and offers. The pairs are checked in `masters.service.ts` against the stored item. */
const itemDetailInputs = {
  alias: z.string().trim().min(1).max(40).nullable().optional(),
  barcode: barcodeField.nullable().optional(),
  description: z.string().trim().min(1).max(500).nullable().optional(),
  groupId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  maxStock: unsignedRateString.optional(),
  altUnit: unitField.nullable().optional(),
  altUnitFactor: unitFactorString.nullable().optional(),
  altBarcode: barcodeField.nullable().optional(),
  schemeBuyQuantity: positiveRate.nullable().optional(),
  schemeFreeQuantity: positiveRate.nullable().optional(),
};

export const createItemBody = z.object({
  name: z.string().trim().min(1),
  code: z.string().trim().min(1).optional(),
  itemType: itemType.default('goods'),
  unit: unitField,
  /** Required for `itemType = 'goods'`, a SAC or nothing for `itemType = 'service'` — enforced in `masters.service.ts` (both directions, so create and update agree), since it depends on the sibling `itemType` field. */
  hsnCode: itemHsnCode.optional(),
  taxRateId: z.string().uuid().optional(),
  saleRate: unsignedRateString.optional(),
  purchaseRate: unsignedRateString.optional(),
  openingStock: unsignedRateString.optional(),
  openingStockRate: unsignedRateString.optional(),
  reorderLevel: unsignedRateString.optional(),
  tracking: itemTracking.optional(),
  tracksExpiry: z.boolean().optional(),
  ...itemDetailInputs,
});
export type CreateItemBody = z.infer<typeof createItemBody>;

/** `.strict()` so sending `status` (or any other unknown field) here is a real `400 VALIDATION_FAILED`, not a silent no-op. */
export const updateItemBody = z
  .object({
    name: z.string().trim().min(1).optional(),
    code: z.string().trim().min(1).nullable().optional(),
    itemType: itemType.optional(),
    unit: unitField.optional(),
    hsnCode: itemHsnCode.nullable().optional(),
    taxRateId: z.string().uuid().nullable().optional(),
    saleRate: unsignedRateString.optional(),
    purchaseRate: unsignedRateString.optional(),
    openingStock: unsignedRateString.optional(),
    openingStockRate: unsignedRateString.optional(),
    reorderLevel: unsignedRateString.optional(),
    tracking: itemTracking.optional(),
    tracksExpiry: z.boolean().optional(),
    ...itemDetailInputs,
  })
  .strict();
export type UpdateItemBody = z.infer<typeof updateItemBody>;
