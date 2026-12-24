import { z } from 'zod';

import { money } from './common.js';
import { mastersPartyType } from './txns.js';
import { stateCodeShape } from '../masters/parties.js';
import { listQuery } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** T-0403 — the statement-party register: shapes and the Masters-type default. */

const uuid = z.string().uuid();

const mastersPartySummary = z.object({ id: uuid, name: z.string(), partyType: mastersPartyType });

/** T-0804: the ledger a statement party settles to (mutually exclusive with `linkedParty`). */
const linkedLedgerSummary = z.object({ id: uuid, name: z.string(), groupName: z.string() });

export const statementPartyResponse = z.object({
  id: uuid,
  name: z.string(),
  origin: z.enum(['detected', 'manual']),
  status: z.enum(['active', 'merged']),
  mergedIntoId: uuid.nullable(),
  linkedParty: mastersPartySummary.nullable(),
  linkSource: z.enum(['auto', 'user', 'created']).nullable(),
  /** T-0804 (Q-ACC-13 A): set when the party settles to a ledger instead of a Masters party. */
  linkedLedger: linkedLedgerSummary.nullable(),
  /** Detail endpoint only, and only while unlinked: active Masters parties whose normalised name or legal name equals this party's key. Otherwise []. */
  mastersMatches: z.array(mastersPartySummary),
  /** Sides among this party's assigned + detected-unassigned rows, for `defaultMastersPartyType`. */
  sidesPresent: z.object({ purchase: z.boolean(), sales: z.boolean() }),
  /** `sample_raw` values, at most 20, detail endpoint only (`[]` in lists). */
  aliases: z.array(z.string()),
  /** Visible, non-duplicate rows DETECTED as this party and still unassigned. */
  unassignedCount: z.number().int(),
  /** Rows ASSIGNED to this party. */
  assignedCount: z.number().int(),
  purchaseTotal: money,
  salesTotal: money,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type StatementPartyResponse = z.infer<typeof statementPartyResponse>;

/** `?hasUnassigned=false` must mean false, which `z.coerce.boolean()` (Boolean("false") === true) would get wrong. */
const queryBoolean = z.enum(['true', 'false']).transform((value) => value === 'true');

export const listStatementPartiesQuery = listQuery.extend({
  hasUnassigned: queryBoolean.optional(),
  hasAssigned: queryBoolean.optional(),
  linked: queryBoolean.optional(),
  status: z.enum(['active', 'merged', 'all']).default('active'),
});
export type ListStatementPartiesQuery = z.infer<typeof listStatementPartiesQuery>;

export const createStatementPartyBody = z.object({ name: z.string().trim().min(2).max(120) }).strict();
export type CreateStatementPartyBody = z.infer<typeof createStatementPartyBody>;

export const updateStatementPartyBody = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    /** A uuid links to that Masters party; `null` unlinks. */
    partyId: uuid.nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, VALIDATION_CODES.EMPTY_PATCH);
export type UpdateStatementPartyBody = z.infer<typeof updateStatementPartyBody>;

/** `PUT /statement/parties/:id/ledger` — a ledger id settles the party, `null` unsettles it (T-0804 D5). */
export const settleLedgerBody = z.object({ ledgerId: uuid.nullable() }).strict();
export type SettleLedgerBody = z.infer<typeof settleLedgerBody>;

export const mergeStatementPartyBody = z.object({ intoPartyId: uuid }).strict();
export type MergeStatementPartyBody = z.infer<typeof mergeStatementPartyBody>;

export const createMastersPartyBody = z.object({ partyType: mastersPartyType, stateCode: stateCodeShape }).strict();
export type CreateMastersPartyBody = z.infer<typeof createMastersPartyBody>;

/**
 * The Masters party type to PREFILL when adding a statement party to Masters
 * (M2-D16 default): purchase rows only → supplier, sales rows only →
 * customer, both (or neither) → both. The server never derives this silently;
 * it validates whatever the client sends. Changing it moves no row: side stays
 * per row (PO-3).
 */
export function defaultMastersPartyType(sides: { purchase: boolean; sales: boolean }): 'customer' | 'supplier' | 'both' {
  if (sides.purchase && !sides.sales) return 'supplier';
  if (sides.sales && !sides.purchase) return 'customer';
  return 'both';
}
