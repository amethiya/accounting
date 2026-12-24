import { z } from 'zod';

import { masterBaseFields, masterListQuery } from './common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

export const hsnKind = z.enum(['hsn', 'sac']);
export type HsnKind = z.infer<typeof hsnKind>;

export const listHsnCodesQuery = masterListQuery.extend({ kind: hsnKind.optional() });
export type ListHsnCodesQuery = z.infer<typeof listHsnCodesQuery>;

export const hsnCodeResponse = z.object({
  ...masterBaseFields,
  code: z.string(),
  kind: hsnKind,
  description: z.string(),
  defaultTaxRateId: z.string().uuid().nullable(),
});
export type HsnCodeResponse = z.infer<typeof hsnCodeResponse>;

/** `code` is 4/6/8 digits for `hsn`, exactly 6 for `sac` — enforced in the service (needs `kind` to pick the right rule; a single Zod regex can't branch on a sibling field cleanly here). */
export const createHsnCodeBody = z.object({
  code: z.string().trim().regex(/^\d+$/, VALIDATION_CODES.DIGITS_ONLY),
  kind: hsnKind.default('hsn'),
  description: z.string().trim().min(1),
  defaultTaxRateId: z.string().uuid().optional(),
});
export type CreateHsnCodeBody = z.infer<typeof createHsnCodeBody>;

/** `.strict()` so sending `status` (or any other unknown field) here is a real `400 VALIDATION_FAILED`, not a silent no-op. */
export const updateHsnCodeBody = z
  .object({
    code: z.string().trim().regex(/^\d+$/, VALIDATION_CODES.DIGITS_ONLY).optional(),
    kind: hsnKind.optional(),
    description: z.string().trim().min(1).optional(),
    defaultTaxRateId: z.string().uuid().nullable().optional(),
  })
  .strict();
export type UpdateHsnCodeBody = z.infer<typeof updateHsnCodeBody>;
