import { z } from 'zod';

import { masterBaseFields, masterListQuery } from './common.js';

export const ledgerNature = z.enum(['asset', 'liability', 'income', 'expense']);
export type LedgerNature = z.infer<typeof ledgerNature>;

/** `masterListQuery` + this resource's extra filters (`parentId`, `nature` — per the ticket's per-resource filter table). */
export const listLedgerGroupsQuery = masterListQuery.extend({
  parentId: z.string().uuid().optional(),
  nature: ledgerNature.optional(),
});
export type ListLedgerGroupsQuery = z.infer<typeof listLedgerGroupsQuery>;

export const ledgerGroupResponse = z.object({
  ...masterBaseFields,
  name: z.string(),
  parentId: z.string().uuid().nullable(),
  nature: ledgerNature,
});
export type LedgerGroupResponse = z.infer<typeof ledgerGroupResponse>;

export const createLedgerGroupBody = z.object({
  name: z.string().trim().min(1),
  nature: ledgerNature,
  parentId: z.string().uuid().nullable().optional(),
});
export type CreateLedgerGroupBody = z.infer<typeof createLedgerGroupBody>;

/**
 * `status` is deliberately absent — see `common.ts`'s `statusBody` doc
 * comment (T-0301 AC 8). `nature` and `parentId` are accepted here but the
 * service rejects a `nature` change on a row with children or is_system
 * true, and re-runs the cycle/same-company/nature-match checks on a
 * `parentId` change. `.strict()` so sending `status` (or any other unknown
 * field) here is a real `400 VALIDATION_FAILED`, not a silent no-op.
 */
export const updateLedgerGroupBody = z
  .object({
    name: z.string().trim().min(1).optional(),
    nature: ledgerNature.optional(),
    parentId: z.string().uuid().nullable().optional(),
  })
  .strict();
export type UpdateLedgerGroupBody = z.infer<typeof updateLedgerGroupBody>;
