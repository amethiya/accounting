import { z } from 'zod';

import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Stock ledger vocabulary (T-1201 D4-D6). One table, typed kinds; M5/M6 add their
 * own kinds with `ALTER TYPE ... ADD VALUE` in their own tickets and extend
 * `KIND_META` here.
 */
export const stockDirection = z.enum(['in', 'out']);
export type StockDirection = z.infer<typeof stockDirection>;

export const STOCK_MOVEMENT_KINDS = ['transfer_out', 'transfer_in', 'adjustment_in', 'adjustment_out', 'sale_out', 'challan_out', 'sales_return_in', 'purchase_in', 'purchase_return_out', 'production_out', 'production_in', 'packing_out'] as const;
export const stockMovementKind = z.enum(STOCK_MOVEMENT_KINDS);
export type StockMovementKind = z.infer<typeof stockMovementKind>;

export interface StockKindMeta {
  direction: StockDirection;
  /** Whether the movement changes company-level stock value (transfers do not, Q-INV-09 A). */
  valued: boolean;
}

export const KIND_META = {
  transfer_out: { direction: 'out', valued: false },
  transfer_in: { direction: 'in', valued: false },
  adjustment_in: { direction: 'in', valued: true },
  adjustment_out: { direction: 'out', valued: true },
  // T-1301 D12 (M5). An inward sales_return_in with a NULL unit cost means the current unit cost on its date (Q-SAL-12 A).
  sale_out: { direction: 'out', valued: true },
  challan_out: { direction: 'out', valued: true },
  sales_return_in: { direction: 'in', valued: true },
  // T-1401 D13 (M6). purchase_in carries the bill's unit cost; purchase_return_out is valued by the engine at the current cost (Q-PUR-13 A).
  purchase_in: { direction: 'in', valued: true },
  purchase_return_out: { direction: 'out', valued: true },
  // Manufacturing. production_in carries the cost of the units made (or of the materials put back); production_out is valued by the engine.
  production_out: { direction: 'out', valued: true },
  production_in: { direction: 'in', valued: true },
  // T-6605. Packing material that went out with the goods of a challan or an invoice; belongs to that document.
  packing_out: { direction: 'out', valued: true },
} as const satisfies Record<StockMovementKind, StockKindMeta>;

export const inventoryDocStatus = z.enum(['draft', 'posted', 'discarded', 'voided']);
export type InventoryDocStatus = z.infer<typeof inventoryDocStatus>;

export const INVENTORY_DOC_TYPES = ['stock_transfer', 'stock_adjustment'] as const;
export const inventoryDocType = z.enum(INVENTORY_DOC_TYPES);
export type InventoryDocType = z.infer<typeof inventoryDocType>;

export const stockAdjustmentReason = z.enum(['shortage', 'damage', 'expiry', 'excess', 'physical_count', 'other']);
export type StockAdjustmentReason = z.infer<typeof stockAdjustmentReason>;

export const valuationMethod = z.enum(['weighted_average', 'fifo']);
export type ValuationMethod = z.infer<typeof valuationMethod>;

/** NUMERIC(18,4) on the wire as a decimal string; strictly positive. */
export const quantityString = z
  .string()
  .regex(/^\d{1,14}(\.\d{1,4})?$/, VALIDATION_CODES.RATE_FORMAT_INVALID)
  .refine((v) => /[1-9]/.test(v), VALIDATION_CODES.TOO_SMALL);

/** NUMERIC(18,4) unit cost, never negative. */
export const unitCostString = z.string().regex(/^\d{1,14}(\.\d{1,4})?$/, VALIDATION_CODES.RATE_FORMAT_INVALID);

export const isoDateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);

/**
 * Warning codes returned by the stock write path and document validation. Batches and serial numbers add two:
 * STOCK_LOT_MISSING { itemId, item, quantity }: goods come in without a batch;
 * STOCK_LOT_PROBLEM { reason, item, lot, ... }: the document cannot be posted until this is put right (`reason` is an error reason).
 */
export const stockWarning = z.object({
  code: z.enum(['STOCK_GOES_NEGATIVE', 'DATE_IN_FUTURE', 'STOCK_LOT_MISSING', 'STOCK_LOT_PROBLEM']),
  params: z.record(z.union([z.string(), z.number()])),
});
export type StockWarning = z.infer<typeof stockWarning>;
