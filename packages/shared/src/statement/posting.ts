import { z } from 'zod';

import { money } from './common.js';
import { statementTxnFilter, txnSelection } from './txns.js';
import { unsignedMoneyString } from '../masters/common.js';

/** T-0803 — statement posting: preview, post and unpost. */

const uuid = z.string().uuid();

/** The most rows one post or unpost request may touch (D2). */
export const STATEMENT_POST_MAX = 2000;

/** Why a selected row cannot post (D3). One reason per row, first match in this order. */
export const statementPostSkipReason = z.enum([
  'already_posted',
  'duplicate',
  'unassigned',
  'party_unlinked',
  'ledger_inactive',
  /** T-0804 D2, re-checked at post time: the settle-to ledger has since moved under a party-control or Duties & Taxes group. */
  'ledger_not_allowed',
  'bank_ledger_missing',
  'same_ledger',
  'before_books_start',
  'period_locked',
  'flagged_excluded',
  /** T-1607 D8: the row already reconciles against a banking entry, so posting it would book the same money twice. */
  'reconciled',
]);
export type StatementPostSkipReason = z.infer<typeof statementPostSkipReason>;

export const statementPostSkipped = z.object({
  count: z.number().int(),
  byReason: z.array(z.object({ reason: statementPostSkipReason, count: z.number().int() })),
});
export type StatementPostSkipped = z.infer<typeof statementPostSkipped>;

/** Like `txnSelection`, but a filter defaults to ASSIGNED rows: posting needs a party, so `{}` means "everything assigned". */
export const postSelection = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('ids'), ids: z.array(z.string().uuid()).min(1).max(500) }),
  z.object({
    mode: z.literal('filter'),
    filter: statementTxnFilter.extend({ assignment: z.enum(['unassigned', 'assigned', 'all']).default('assigned') }),
    expectedCount: z.number().int().min(1).max(10000),
  }),
]);

export type PostSelection = z.infer<typeof postSelection>;

export const postPreviewBody = z.object({
  selection: postSelection,
  includeFlagged: z.boolean().default(false),
});
export type PostPreviewBody = z.infer<typeof postPreviewBody>;

const kindTotal = z.object({ count: z.number().int(), total: money });

export const postPreview = z.object({
  eligible: z.object({
    count: z.number().int(),
    totalDebit: money,
    totalCredit: money,
    payments: kindTotal,
    receipts: kindTotal,
    /** T-0804 D3: rows settled to a cash or bank ledger post as contra. Not counted in payments or receipts. */
    contras: kindTotal,
    dateFrom: z.string().nullable(),
    dateTo: z.string().nullable(),
    /** Opaque. A hash of the eligible rows and the ledgers they would post to; send it back in `expected.selectionToken`. */
    selectionToken: z.string(),
  }),
  /** `count`: flagged rows that would otherwise post. `includedCount`: how many of them this request includes. */
  flagged: z.object({ count: z.number().int(), includedCount: z.number().int() }),
  skipped: statementPostSkipped,
});
export type PostPreview = z.infer<typeof postPreview>;

export const postTxnsBody = z.object({
  selection: postSelection,
  includeFlagged: z.boolean().default(false),
  /** Must be exactly `true`; checked by the service so the answer is the typed STATEMENT_POST_NOT_CONFIRMED. */
  confirmed: z.boolean(),
  /** The preview's numbers. A difference is a 409 STATEMENT_SELECTION_CHANGED and nothing is written. */
  expected: z.object({
    count: z.number().int().min(0),
    totalDebit: unsignedMoneyString,
    totalCredit: unsignedMoneyString,
    selectionToken: z.string().min(1).max(128),
  }),
});
export type PostTxnsBody = z.infer<typeof postTxnsBody>;

export const postResult = z.object({
  batchId: uuid,
  posted: z.object({
    count: z.number().int(),
    totalDebit: money,
    totalCredit: money,
    payments: z.number().int(),
    receipts: z.number().int(),
    /** T-0804: rows that posted as contra. Absent on batches stored before T-0804. */
    contras: z.number().int().optional(),
    firstNumber: z.string().nullable(),
    lastNumber: z.string().nullable(),
  }),
  skipped: statementPostSkipped,
});
export type PostResult = z.infer<typeof postResult>;

export const unpostTxnsBody = z.object({
  selection: txnSelection,
  reason: z.string().trim().min(1).max(500),
});
export type UnpostTxnsBody = z.infer<typeof unpostTxnsBody>;

export const unpostResult = z.object({
  count: z.number().int(),
  totalDebit: money,
  totalCredit: money,
});
export type UnpostResult = z.infer<typeof unpostResult>;
