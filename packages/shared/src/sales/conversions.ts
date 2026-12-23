import { z } from 'zod';

import { quantityString } from '../inventory/kinds.js';
import { VALIDATION_CODES } from '../validation-codes.js';
import { salesDocType } from './common.js';

/**
 * Document conversion (T-1304). The allowed pairs are quotation to proforma,
 * order or invoice, proforma to invoice, order to challan or invoice, challan to invoice (T-1302 D9); credit
 * notes start from an invoice (T-1305) and are not conversions.
 */
export const CONVERSION_TARGET_TYPES = ['proforma_invoice', 'sales_order', 'delivery_challan', 'sales_invoice'] as const;
export const conversionTargetType = z.enum(CONVERSION_TARGET_TYPES);
export type ConversionTargetType = z.infer<typeof conversionTargetType>;

/** Which source types may feed which target (T-1302 D9). */
export const CONVERSION_PAIRS = {
  proforma_invoice: ['quotation'],
  sales_order: ['quotation'],
  delivery_challan: ['sales_order'],
  sales_invoice: ['quotation', 'proforma_invoice', 'sales_order', 'delivery_challan'],
} as const satisfies Record<ConversionTargetType, readonly z.infer<typeof salesDocType>[]>;

/** One source document; without `lines`, every line with a remaining quantity is taken in full. */
export const conversionSource = z
  .object({
    documentId: z.string().uuid(),
    lines: z
      .array(z.object({ lineId: z.string().uuid(), quantity: quantityString }).strict())
      .min(1, VALIDATION_CODES.TOO_FEW)
      .max(500, VALIDATION_CODES.TOO_MANY)
      .optional(),
  })
  .strict();
export type ConversionSource = z.infer<typeof conversionSource>;

export const conversionBody = z
  .object({
    targetType: conversionTargetType,
    sources: z.array(conversionSource).min(1, VALIDATION_CODES.TOO_FEW).max(20, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type ConversionBody = z.infer<typeof conversionBody>;

export const conversionCandidatesQuery = z.object({ targetType: conversionTargetType, customerId: z.string().uuid() });
export type ConversionCandidatesQuery = z.infer<typeof conversionCandidatesQuery>;

export const conversionCandidatesView = z.object({
  sources: z.array(
    z.object({
      id: z.string().uuid(),
      docType: salesDocType,
      number: z.string().nullable(),
      date: z.string(),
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
export type ConversionCandidatesView = z.infer<typeof conversionCandidatesView>;
