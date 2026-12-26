import { z } from 'zod';

import { isoDay, optionalId, optionalText, recordListQuery, recordVersion, refView } from '../module-common/index.js';
import { unsignedRateString } from '../masters/common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** Stock counting sheets (T-6607). An item nobody counted is not the same as an item with none left. */
export const stockCountFill = z.enum(['all', 'in_stock', 'empty']);
export type StockCountFill = z.infer<typeof stockCountFill>;
export const stockCountStatus = z.enum(['open', 'done', 'discarded']);
export type StockCountStatus = z.infer<typeof stockCountStatus>;

/** What one stock adjustment holds, because a finished sheet becomes one. */
export const STOCK_COUNT_MAX_LINES = 500;

export const stockCountBody = z
  .object({
    date: isoDay,
    /** Left out, the main store. */
    godownId: optionalId,
    groupId: optionalId,
    categoryId: optionalId,
    /** Every item, those the books say are in the store, or none: an empty sheet fills up by scanning. */
    fill: stockCountFill.default('all'),
    note: optionalText(500),
  })
  .strict();
export type StockCountBody = z.infer<typeof stockCountBody>;

export const stockCountListQuery = recordListQuery.extend({ status: stockCountStatus.optional() });
export type StockCountListQuery = z.infer<typeof stockCountListQuery>;

export const stockCountView = z.object({
  id: z.string().uuid(),
  date: z.string(),
  godown: refView,
  status: stockCountStatus,
  note: z.string().nullable(),
  items: z.number().int(),
  counted: z.number().int(),
  createdBy: z.string(),
  createdAt: z.string(),
  version: z.number().int(),
});
export type StockCountView = z.infer<typeof stockCountView>;

export const stockCountLineView = z.object({
  id: z.string().uuid(),
  item: z.object({ id: z.string().uuid(), name: z.string(), code: z.string().nullable(), barcode: z.string().nullable(), unit: z.string(), groupName: z.string().nullable() }),
  /** What the books say on the day of the count; fixed once the count is finished. */
  book: z.string(),
  counted: z.string().nullable(),
  /** Counted less book, or null when nobody counted it. */
  difference: z.string().nullable(),
  note: z.string().nullable(),
});
export type StockCountLineView = z.infer<typeof stockCountLineView>;

export const stockCountDetail = stockCountView.extend({
  lines: z.array(stockCountLineView),
  adjustment: z.object({ id: z.string().uuid(), number: z.string().nullable(), status: z.string() }).nullable(),
});
export type StockCountDetail = z.infer<typeof stockCountDetail>;

export const stockCountLinesBody = z
  .object({
    version: recordVersion,
    lines: z
      .array(z.object({ id: z.string().uuid(), counted: unsignedRateString.nullable(), note: optionalText(200) }).strict())
      .min(1, VALIDATION_CODES.TOO_FEW)
      .max(1000, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type StockCountLinesBody = z.infer<typeof stockCountLinesBody>;

/** One scan adds what the barcode stands for; an item missing from the sheet is added to it. */
export const stockCountScanBody = z.object({ code: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(60, VALIDATION_CODES.TOO_LONG) }).strict();
export type StockCountScanBody = z.infer<typeof stockCountScanBody>;
export const stockCountScanResult = z.object({ line: stockCountLineView, added: z.string(), version: z.number().int() });
export type StockCountScanResult = z.infer<typeof stockCountScanResult>;

export const stockCountItemsBody = z.object({ itemIds: z.array(z.string().uuid()).min(1, VALIDATION_CODES.TOO_FEW).max(200, VALIDATION_CODES.TOO_MANY) }).strict();
export type StockCountItemsBody = z.infer<typeof stockCountItemsBody>;
