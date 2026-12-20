import { z } from 'zod';

import { quantityString } from '../inventory/kinds.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Purchase order to bill conversion (T-1404). The only pair in v1 (Q-PUR-09): purchase orders
 * feed a purchase bill. Debit notes start from a posted bill (T-1405) and are not conversions.
 */

/** One source order; without `lines`, every line with a remaining quantity is taken in full. */
export const purchaseConversionSource = z
  .object({
    documentId: z.string().uuid(),
    lines: z
      .array(z.object({ lineId: z.string().uuid(), quantity: quantityString }).strict())
      .min(1, VALIDATION_CODES.TOO_FEW)
      .max(500, VALIDATION_CODES.TOO_MANY)
      .optional(),
  })
  .strict();
export type PurchaseConversionSource = z.infer<typeof purchaseConversionSource>;

export const purchaseConversionBody = z
  .object({ sources: z.array(purchaseConversionSource).min(1, VALIDATION_CODES.TOO_FEW).max(20, VALIDATION_CODES.TOO_MANY) })
  .strict();
export type PurchaseConversionBody = z.infer<typeof purchaseConversionBody>;

export const purchaseConversionCandidatesQuery = z.object({ supplierId: z.string().uuid() });
export type PurchaseConversionCandidatesQuery = z.infer<typeof purchaseConversionCandidatesQuery>;

export const purchaseConversionCandidatesView = z.object({
  sources: z.array(
    z.object({
      id: z.string().uuid(),
      number: z.string().nullable(),
      date: z.string(),
      placeOfSupply: z.string(),
      lines: z.array(
        z.object({
          lineId: z.string().uuid(),
          lineNo: z.number().int(),
          item: z.object({ id: z.string().uuid(), name: z.string() }),
          quantity: z.string(),
          remaining: z.string(),
        }),
      ),
    }),
  ),
});
export type PurchaseConversionCandidatesView = z.infer<typeof purchaseConversionCandidatesView>;
