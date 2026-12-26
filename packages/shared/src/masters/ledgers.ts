import { z } from 'zod';

import { drCr, masterBaseFields, masterListQuery, unsignedMoneyString } from './common.js';

export const listLedgersQuery = masterListQuery.extend({ groupId: z.string().uuid().optional() });
export type ListLedgersQuery = z.infer<typeof listLedgersQuery>;

export const ledgerResponse = z.object({
  ...masterBaseFields,
  name: z.string(),
  code: z.string().nullable(),
  groupId: z.string().uuid(),
  openingBalance: unsignedMoneyString,
  openingDrCr: drCr,
  /** T-1705: expense ledger whose charge is non-cash (cash flow adds it back). */
  isNonCashExpense: z.boolean(),
  /** A short name, searched like the name. */
  alias: z.string().nullable(),
});
export type LedgerResponse = z.infer<typeof ledgerResponse>;

const ledgerAlias = z.string().trim().min(1).max(60);

export const createLedgerBody = z.object({
  name: z.string().trim().min(1),
  code: z.string().trim().min(1).optional(),
  groupId: z.string().uuid(),
  openingBalance: unsignedMoneyString.optional(),
  openingDrCr: drCr.optional(),
  isNonCashExpense: z.boolean().optional(),
  alias: ledgerAlias.optional(),
});
export type CreateLedgerBody = z.infer<typeof createLedgerBody>;

/**
 * `groupId` IS changeable (a misfiled ledger must be movable), but the
 * service rejects a move to a group in a different company (404 — RLS hides
 * it) or with a different `nature` than the ledger's current group (409 —
 * T-0301: once T-0302's voucher engine exists, changing a ledger's nature
 * mid-life would corrupt any posted balance; recorded here as a doc comment
 * per the ticket, enforced as a plain group-nature-match check for now).
 * `.strict()` so sending `status` (or any other unknown field) here is a
 * real `400 VALIDATION_FAILED`, not a silent no-op.
 */
export const updateLedgerBody = z
  .object({
    name: z.string().trim().min(1).optional(),
    code: z.string().trim().min(1).nullable().optional(),
    groupId: z.string().uuid().optional(),
    openingBalance: unsignedMoneyString.optional(),
    openingDrCr: drCr.optional(),
    isNonCashExpense: z.boolean().optional(),
    alias: ledgerAlias.nullable().optional(),
  })
  .strict();
export type UpdateLedgerBody = z.infer<typeof updateLedgerBody>;
