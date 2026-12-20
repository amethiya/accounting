import { z } from 'zod';

import { masterListQuery, masterStatusValue } from '../masters/common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

export const godownView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  code: z.string().nullable(),
  address: z.string().nullable(),
  isDefault: z.boolean(),
  status: masterStatusValue,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type GodownView = z.infer<typeof godownView>;

export const godownDetail = godownView.extend({
  itemCount: z.number().int(),
  valuesVisible: z.boolean(),
  totalValue: z.string().nullable(),
});
export type GodownDetail = z.infer<typeof godownDetail>;

export const listGodownsQuery = masterListQuery.extend({
  sort: z
    .string()
    .regex(/^(name|code):(asc|desc)$/, VALIDATION_CODES.FORMAT_INVALID)
    .optional(),
});
export type ListGodownsQuery = z.infer<typeof listGodownsQuery>;

const godownName = z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(120, VALIDATION_CODES.TOO_LONG);
const godownCode = z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(20, VALIDATION_CODES.TOO_LONG);
const godownAddress = z.string().trim().max(500, VALIDATION_CODES.TOO_LONG);

export const createGodownBody = z
  .object({ name: godownName, code: godownCode.optional(), address: godownAddress.optional() })
  .strict();
export type CreateGodownBody = z.infer<typeof createGodownBody>;

export const updateGodownBody = z
  .object({ name: godownName.optional(), code: godownCode.nullable().optional(), address: godownAddress.nullable().optional() })
  .strict()
  .refine((b) => Object.keys(b).length > 0, VALIDATION_CODES.EMPTY_PATCH);
export type UpdateGodownBody = z.infer<typeof updateGodownBody>;

export const godownStatusBody = z.object({ status: masterStatusValue }).strict();
export type GodownStatusBody = z.infer<typeof godownStatusBody>;

export const godownIdParams = z.object({ id: z.string().uuid() });
