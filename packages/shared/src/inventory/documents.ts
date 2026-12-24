import { z } from 'zod';

import { paginated } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';
import {
  inventoryDocStatus,
  inventoryDocType,
  isoDateString,
  quantityString,
  stockAdjustmentReason,
  stockDirection,
  stockWarning,
  unitCostString,
} from './kinds.js';
import { lotPicks, lotPickView } from './lots.js';

const narration500 = z.string().trim().max(500, VALIDATION_CODES.TOO_LONG);
const narration200 = z.string().trim().max(200, VALIDATION_CODES.TOO_LONG);

// ------------------------------------------------------------------ inputs

export const transferLineInput = z
  .object({ itemId: z.string().uuid(), quantity: quantityString, narration: narration200.nullish(), lots: lotPicks.optional() })
  .strict();
export type TransferLineInput = z.infer<typeof transferLineInput>;

export const transferBody = z
  .object({
    date: isoDateString,
    fromGodownId: z.string().uuid(),
    toGodownId: z.string().uuid(),
    narration: narration500.nullish(),
    lines: z.array(transferLineInput).min(1, VALIDATION_CODES.TOO_FEW).max(500, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type TransferBody = z.infer<typeof transferBody>;

export const createTransferBody = transferBody.extend({ post: z.boolean().default(false) });
export type CreateTransferBody = z.infer<typeof createTransferBody>;
export const updateTransferBody = transferBody.extend({ expectedVersion: z.number().int().min(1) });
export type UpdateTransferBody = z.infer<typeof updateTransferBody>;

export const adjustmentLineInput = z
  .object({
    itemId: z.string().uuid(),
    /** Optional only while `multi_godown` is off: the default godown is used. */
    godownId: z.string().uuid().optional(),
    direction: stockDirection,
    quantity: quantityString,
    /** `in` lines only, and only from a caller holding `accounting.view` (T-1201 D14). */
    unitCost: unitCostString.optional(),
    reason: stockAdjustmentReason,
    narration: narration200.nullish(),
    lots: lotPicks.optional(),
  })
  .strict();
export type AdjustmentLineInput = z.infer<typeof adjustmentLineInput>;

export const adjustmentBody = z
  .object({
    date: isoDateString,
    narration: narration500.nullish(),
    lines: z.array(adjustmentLineInput).min(1, VALIDATION_CODES.TOO_FEW).max(500, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type AdjustmentBody = z.infer<typeof adjustmentBody>;

export const createAdjustmentBody = adjustmentBody.extend({ post: z.boolean().default(false) });
export type CreateAdjustmentBody = z.infer<typeof createAdjustmentBody>;
export const updateAdjustmentBody = adjustmentBody.extend({ expectedVersion: z.number().int().min(1) });
export type UpdateAdjustmentBody = z.infer<typeof updateAdjustmentBody>;

export const inventoryExpectedVersionBody = z.object({ expectedVersion: z.number().int().min(1) }).strict();
export type InventoryExpectedVersionBody = z.infer<typeof inventoryExpectedVersionBody>;
export const voidDocumentBody = z
  .object({
    expectedVersion: z.number().int().min(1),
    reason: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(500, VALIDATION_CODES.TOO_LONG),
  })
  .strict();
export type VoidDocumentBody = z.infer<typeof voidDocumentBody>;

export const inventoryDocParams = z.object({ id: z.string().uuid() });

export const listInventoryDocsQuery = z.object({
  status: inventoryDocStatus.optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
  godownId: z.string().uuid().optional(),
  itemId: z.string().uuid().optional(),
  search: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  sort: z.enum(['date', 'number']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type ListInventoryDocsQuery = z.infer<typeof listInventoryDocsQuery>;

// ------------------------------------------------------------------- views

const godownRef = z.object({ id: z.string().uuid(), name: z.string() });
const itemRef = z.object({ id: z.string().uuid(), name: z.string(), code: z.string().nullable(), unit: z.string() });

/** Filled by T-1205 (always null before it lands). */
export const inventoryReviewHead = z.object({ itemId: z.string().uuid(), state: z.string(), version: z.number().int() });
export type InventoryReviewHead = z.infer<typeof inventoryReviewHead>;

export const inventoryDocSummary = z.object({
  id: z.string().uuid(),
  type: inventoryDocType,
  number: z.string().nullable(),
  date: isoDateString,
  status: inventoryDocStatus,
  narration: z.string().nullable(),
  lineCount: z.number().int(),
  fromGodown: godownRef.optional(),
  toGodown: godownRef.optional(),
  createdBy: z.object({ id: z.string().uuid(), name: z.string() }),
  createdAt: z.string(),
  postedAt: z.string().nullable(),
  review: inventoryReviewHead.nullable(),
});
export type InventoryDocSummary = z.infer<typeof inventoryDocSummary>;
export const inventoryDocPage = paginated(inventoryDocSummary);

export const transferDetail = inventoryDocSummary.extend({
  version: z.number().int(),
  lines: z.array(z.object({ lineNo: z.number().int(), item: itemRef, quantity: z.string(), narration: z.string().nullable(), lots: z.array(lotPickView).optional() })),
  warnings: z.array(stockWarning),
  voidReason: z.string().nullable(),
  valuesVisible: z.boolean(),
});
export type TransferDetail = z.infer<typeof transferDetail>;

export const adjustmentDetail = inventoryDocSummary.extend({
  version: z.number().int(),
  lines: z.array(
    z.object({
      lineNo: z.number().int(),
      item: itemRef,
      godown: godownRef,
      direction: stockDirection,
      quantity: z.string(),
      unitCost: z.string().nullable(),
      reason: stockAdjustmentReason,
      narration: z.string().nullable(),
      lots: z.array(lotPickView).optional(),
    }),
  ),
  warnings: z.array(stockWarning),
  voidReason: z.string().nullable(),
  valuesVisible: z.boolean(),
});
export type AdjustmentDetail = z.infer<typeof adjustmentDetail>;

export const transferResult = z.object({ transfer: transferDetail, warnings: z.array(stockWarning) });
export const adjustmentResult = z.object({ adjustment: adjustmentDetail, warnings: z.array(stockWarning) });
