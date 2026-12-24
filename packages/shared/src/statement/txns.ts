import { z } from 'zod';

import { rememberBankRule } from './bank-rule-match.js';
import { listQuery, paginated } from '../pagination.js';
import { isoDate, statementChannel } from '../parser-contract.js';
import { statementSide, money } from './common.js';
import { stateCodeShape } from '../masters/parties.js';

/** T-0403 — statement transaction shapes: list filter, selection, assign/unassign bodies. */

const uuid = z.string().uuid();

export const partyRef = z.object({ id: uuid, name: z.string() });
export type PartyRef = z.infer<typeof partyRef>;

export const statementTxnResponse = z.object({
  id: uuid,
  uploadId: uuid,
  bankAccountId: uuid,
  bankAccountName: z.string(),
  seq: z.number().int(),
  page: z.number().int(),
  txnDate: isoDate,
  narration: z.string(),
  reference: z.string().nullable(),
  debit: money.nullable(),
  credit: money.nullable(),
  runningBalance: money.nullable(),
  /** Derived, for convenience. */
  direction: z.enum(['debit', 'credit']),
  /** A decimal string such as "0.9500". */
  confidence: z.string(),
  /** confidence < the low-confidence threshold. */
  lowConfidence: z.boolean(),
  balanceMismatch: z.boolean(),
  channel: statementChannel,
  detectedPartyRaw: z.string().nullable(),
  detectedParty: partyRef.nullable(),
  assignedParty: partyRef.nullable(),
  /** `{ id, name }` of the user who assigned the row. */
  assignedBy: partyRef.nullable(),
  assignedAt: z.string().nullable(),
  /** T-5501: the bank rule that filled this line in, while nobody has changed it since. */
  filledByRule: z.object({ id: uuid, matchText: z.string() }).nullable(),
  side: statementSide,
  sideSource: z.enum(['auto', 'user']),
  duplicateOf: z.object({ txnId: uuid, uploadId: uuid }).nullable(),
  /** T-0803: the voucher this row posted, or null while unposted. */
  voucher: z.object({ id: uuid, number: z.string(), type: z.enum(['payment', 'receipt', 'contra']) }).nullable(),
  postedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type StatementTxnResponse = z.infer<typeof statementTxnResponse>;

export const statementTxnFilter = z.object({
  uploadId: uuid.optional(),
  bankAccountId: uuid.optional(),
  /** `'none'` = unidentified. */
  detectedPartyId: z.union([uuid, z.literal('none')]).optional(),
  assignedPartyId: uuid.optional(),
  assignment: z.enum(['unassigned', 'assigned', 'all']).default('unassigned'),
  direction: z.enum(['debit', 'credit']).optional(),
  side: statementSide.optional(),
  /** Inclusive. `dateFrom > dateTo` is a 400 on both fields (checked by the service). */
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  flags: z.enum(['low_confidence', 'balance_mismatch', 'duplicate']).optional(),
  /** T-0803. Absent = `all`, so existing callers (and their filter types) see no change. */
  posting: z.enum(['unposted', 'posted', 'all']).optional(),
  /** T-5501: `rule` = only lines a bank rule filled in, to check them before posting. */
  filledBy: z.enum(['rule']).optional(),
  /** Narration, reference and detected raw name (ILIKE, `%`/`_` matched literally). */
  search: z.string().trim().min(1).max(100).optional(),
});
export type StatementTxnFilter = z.infer<typeof statementTxnFilter>;

export const listStatementTxnsQuery = listQuery.omit({ search: true }).merge(statementTxnFilter);
export type ListStatementTxnsQuery = z.infer<typeof listStatementTxnsQuery>;

export const statementTxnListResponse = paginated(statementTxnResponse).extend({
  /** Over the WHOLE filtered set, not the page. */
  summary: z.object({ count: z.number().int(), totalDebit: money, totalCredit: money, postedCount: z.number().int() }),
});
export type StatementTxnListResponse = z.infer<typeof statementTxnListResponse>;

export const txnSelection = z.discriminatedUnion('mode', [
  /** De-duplicated server-side. */
  z.object({ mode: z.literal('ids'), ids: z.array(uuid).min(1).max(500) }),
  z.object({
    mode: z.literal('filter'),
    filter: statementTxnFilter,
    expectedCount: z.number().int().min(1).max(10000),
  }),
]);
export type TxnSelection = z.infer<typeof txnSelection>;

export const mastersPartyType = z.enum(['customer', 'supplier', 'both']);

export const mastersPartyChoice = z.discriminatedUnion('mode', [
  /** An existing Masters party. */
  z.object({ mode: z.literal('link'), partyId: uuid }),
  /** A new Masters party with the statement party's name. The server has no default for either field. */
  z.object({ mode: z.literal('create'), partyType: mastersPartyType, stateCode: stateCodeShape }),
]);
export type MastersPartyChoice = z.infer<typeof mastersPartyChoice>;

/** T-0804 D4: how an assignment target gets its link: a Masters party (link or create) or a ledger to settle to. */
export const statementLinkChoice = z.discriminatedUnion('mode', [
  ...mastersPartyChoice.options,
  /** Settle the statement party to this ledger (Q-ACC-13 A). */
  z.object({ mode: z.literal('ledger'), ledgerId: uuid }),
]);
export type StatementLinkChoice = z.infer<typeof statementLinkChoice>;

export const assignTxnsBody = z.object({
  partyId: uuid,
  selection: txnSelection,
  /** REQUIRED when the target is not yet linked to a Masters party or a ledger; FORBIDDEN when it already is (M2-D16, T-0804 D4). */
  link: statementLinkChoice.optional(),
  /** Alias of `link` for one release (T-0804 D4): the T-0411 UI sends this. Send one of the two. */
  mastersParty: mastersPartyChoice.optional(),
  /** T-5501: also make a bank rule, so lines like these fill themselves in next time. */
  remember: rememberBankRule.optional(),
});
export type AssignTxnsBody = z.infer<typeof assignTxnsBody>;

export const unassignTxnsBody = z.object({ fromPartyId: uuid, selection: txnSelection });
export type UnassignTxnsBody = z.infer<typeof unassignTxnsBody>;

export const bulkTxnResult = z.object({
  count: z.number().int(),
  totalDebit: money,
  totalCredit: money,
  partyId: uuid,
});
export type BulkTxnResult = z.infer<typeof bulkTxnResult>;

export const updateStatementTxnBody = z.object({ side: statementSide }).strict();
export type UpdateStatementTxnBody = z.infer<typeof updateStatementTxnBody>;
