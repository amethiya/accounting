import { z } from 'zod';

import { allocationInput } from './allocations.js';
import { reconMatchMethod, BANKING_MAX_ALLOCATIONS } from './common.js';
import { bankingNameRef } from './common.js';
import { bankingCounterparty } from './documents.js';
import { isoDateString } from '../inventory/kinds.js';

/**
 * Bank reconciliation contract (T-1601; behaviour in T-1607). A book entry is one voucher's net amount on the
 * bank account's ledger; a statement entry is one `statement_txns` row. Amounts are signed strings, money in
 * positive. The BRS arithmetic is `computeBrs` in `compute.ts` (D13).
 */

export const bookEntry = z.object({
  voucherId: z.string().uuid(),
  number: z.string(),
  type: z.string(),
  date: z.string(),
  reference: z.string().nullable(),
  narration: z.string().nullable(),
  amount: z.string(),
  chequeNumber: z.string().nullable(),
  instrumentReference: z.string().nullable(),
  document: z.object({ id: z.string().uuid(), docType: z.string() }).nullable(),
  sourceModule: z.string().nullable(),
});
export type BookEntry = z.infer<typeof bookEntry>;

export const statementLine = z.object({
  txnId: z.string().uuid(),
  date: z.string(),
  narration: z.string().nullable(),
  reference: z.string().nullable(),
  amount: z.string(),
  runningBalance: z.string().nullable(),
  uploadId: z.string().uuid(),
  postedVoucher: z.object({ id: z.string().uuid(), number: z.string() }).nullable(),
});
export type StatementLine = z.infer<typeof statementLine>;

/** `statement_posting` is implicit: a line the statement engine posted is matched to its own voucher. */
export const reconMatchMethodView = z.union([reconMatchMethod, z.literal('statement_posting')]);

export const reconStaleReason = z.enum(['voucher_not_posted', 'voucher_changed', 'line_hidden']);

export const reconMatch = z.object({
  id: z.string().uuid(),
  method: reconMatchMethodView,
  clearedOn: z.string(),
  bookEntries: z.array(bookEntry),
  statementLines: z.array(statementLine),
  createdBy: bankingNameRef.nullable(),
  createdAt: z.string().nullable(),
  stale: z.boolean(),
  staleReason: reconStaleReason.nullable(),
});
export type ReconMatch = z.infer<typeof reconMatch>;

const brsSection = <T extends z.ZodTypeAny>(item: T) => z.object({ total: z.string(), items: z.array(item) });

export const brsStatement = z.object({
  asOf: z.string(),
  bookBalance: z.string(),
  addChequesNotPresented: brsSection(bookEntry),
  lessDepositsNotCredited: brsSection(bookEntry),
  addBankCreditsNotInBooks: brsSection(statementLine),
  lessBankDebitsNotInBooks: brsSection(statementLine),
  computedBankBalance: z.string(),
  statementClosing: z.string().nullable(),
  difference: z.string().nullable(),
  statementClosingUnknown: z.boolean(),
});
export type BrsStatement = z.infer<typeof brsStatement>;

export const reconAccountRow = z.object({
  bankAccount: z.object({ id: z.string().uuid(), name: z.string(), bankName: z.string().nullable(), accountNumberLast4: z.string() }),
  ledger: bankingNameRef.nullable(),
  latestStatementDate: z.string().nullable(),
  lastClearedOn: z.string().nullable(),
  unreconciledBookCount: z.number().int(),
  unreconciledStatementCount: z.number().int(),
});
export type ReconAccountRow = z.infer<typeof reconAccountRow>;
export const reconAccountsResponse = z.object({ items: z.array(reconAccountRow) });

export const reconBankAccountParams = z.object({ bankAccountId: z.string().uuid() });
export const reconWorkspaceQuery = z.object({ asOf: isoDateString.optional(), from: isoDateString.optional() }).strict();
export type ReconWorkspaceQuery = z.infer<typeof reconWorkspaceQuery>;

export const reconWorkspace = z.object({
  account: reconAccountRow,
  asOf: z.string(),
  brs: brsStatement,
  unmatchedBook: z.array(bookEntry),
  unmatchedStatement: z.array(statementLine),
  matched: z.array(reconMatch),
  needsAttention: z.array(reconMatch),
  /** Lists are capped at 2,000 each. */
  truncated: z.object({ unmatchedBook: z.boolean(), unmatchedStatement: z.boolean(), matched: z.boolean() }),
});
export type ReconWorkspace = z.infer<typeof reconWorkspace>;

export const reconProposal = z.object({
  voucherId: z.string().uuid(),
  txnId: z.string().uuid(),
  rule: z.string(),
  dayGap: z.number().int(),
  book: bookEntry,
  line: statementLine,
});
export const reconProposalResponse = z.object({
  proposals: z.array(reconProposal),
  ambiguousCount: z.number().int(),
  token: z.string(),
});
export type ReconProposalResponse = z.infer<typeof reconProposalResponse>;

export const autoMatchPreviewBody = z.object({ asOf: isoDateString }).strict();
export const autoMatchBody = z
  .object({
    asOf: isoDateString,
    confirmed: z.literal(true),
    expected: z.object({ count: z.number().int().min(0), token: z.string().min(1) }).strict(),
  })
  .strict();
export type AutoMatchBody = z.infer<typeof autoMatchBody>;
export const autoMatchResponse = z.object({ created: z.number().int(), matches: z.array(reconMatch) });

/** Manual match (T-1607 D6): with statement lines Σ book = Σ statement; with none, `clearedOn` is required. */
export const manualMatchBody = z
  .object({
    voucherIds: z.array(z.string().uuid()).min(1).max(50),
    txnIds: z.array(z.string().uuid()).max(50).default([]),
    clearedOn: isoDateString.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.txnIds.length === 0 && v.clearedOn === undefined) {
      ctx.addIssue({ code: 'custom', path: ['clearedOn'], message: 'REQUIRED' });
    }
  });
export type ManualMatchBody = z.infer<typeof manualMatchBody>;

export const undoMatchBody = z.object({ reason: z.string().trim().min(1).max(200).optional() }).strict();
export const reconMatchParams = z.object({ bankAccountId: z.string().uuid(), matchId: z.string().uuid() });

/** `GET .../brs` (T-1607 #7): the BRS as of a date (default today). */
export const reconBrsQuery = z.object({ asOf: isoDateString.optional() }).strict();
export type ReconBrsQuery = z.infer<typeof reconBrsQuery>;

/** Entry from a statement line (T-1607 D9, #8): counterparty and allocations from the body; the rest comes from the line. */
export const reconStatementLineParams = z.object({ bankAccountId: z.string().uuid(), txnId: z.string().uuid() });
export const statementLineEntryBody = z
  .object({
    counterparty: bankingCounterparty,
    allocations: z.array(allocationInput).max(BANKING_MAX_ALLOCATIONS).optional(),
    narration: z.string().trim().min(1).max(1000).optional(),
    post: z.boolean().optional(),
    confirmed: z.boolean().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.allocations && v.allocations.length > 0 && v.counterparty.kind !== 'party') {
      ctx.addIssue({ code: 'custom', path: ['allocations'], message: 'NOT_ALLOWED' });
    }
    const seen = new Set<string>();
    (v.allocations ?? []).forEach((a, i) => {
      const key = `${a.targetType}:${a.targetId}`;
      if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['allocations', i, 'targetId'], message: 'DUPLICATE' });
      seen.add(key);
    });
  });
export type StatementLineEntryBody = z.infer<typeof statementLineEntryBody>;
