import { z } from 'zod';

import { masterBaseFields, masterListQuery } from './common.js';

export const listExpenseCategoriesQuery = masterListQuery;
export type ListExpenseCategoriesQuery = z.infer<typeof listExpenseCategoriesQuery>;

export const expenseCategoryResponse = z.object({
  ...masterBaseFields,
  name: z.string(),
  ledgerId: z.string().uuid().nullable(),
});
export type ExpenseCategoryResponse = z.infer<typeof expenseCategoryResponse>;

/** `ledgerId` is optional — when omitted the service creates a ledger of the same name under *Indirect Expenses*, matching the provisioning seed's own behaviour (T-0301). */
export const createExpenseCategoryBody = z.object({
  name: z.string().trim().min(1),
  ledgerId: z.string().uuid().optional(),
});
export type CreateExpenseCategoryBody = z.infer<typeof createExpenseCategoryBody>;

/** `.strict()` so sending `status` (or any other unknown field) here is a real `400 VALIDATION_FAILED`, not a silent no-op. */
export const updateExpenseCategoryBody = z
  .object({
    name: z.string().trim().min(1).optional(),
    ledgerId: z.string().uuid().nullable().optional(),
  })
  .strict();
export type UpdateExpenseCategoryBody = z.infer<typeof updateExpenseCategoryBody>;
