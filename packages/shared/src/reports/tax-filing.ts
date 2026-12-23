import { z } from 'zod';

import { reportMeta } from './common.js';

/** T-2004: the two tax-filing support reports. Dates `YYYY-MM-DD`, money as decimal strings. */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuid = z.string().uuid();
const money = z.string();
const range = z.object({ dateFrom: isoDate, dateTo: isoDate });

// ------------------------------------------------- statement category summary

export const statementCategorySummaryQuery = range.extend({ bankAccountId: uuid.optional() });
export type StatementCategorySummaryQuery = z.infer<typeof statementCategorySummaryQuery>;

export const statementCategoryTotals = z.object({
  transactions: z.number().int(),
  /** Of those, already posted to the books. */
  posted: z.number().int(),
  /** Money out of the bank. */
  payments: money,
  /** Money into the bank. */
  receipts: money,
  /** Receipts less payments. */
  net: money,
});
export type StatementCategoryTotals = z.infer<typeof statementCategoryTotals>;

export const statementCategoryRow = statementCategoryTotals.extend({
  /** The statement group the accountant assigned. */
  groupId: uuid,
  name: z.string(),
  side: z.enum(['purchase', 'sales']),
  linkedTo: z.object({ kind: z.enum(['party', 'ledger']), name: z.string() }).nullable(),
});
export type StatementCategoryRow = z.infer<typeof statementCategoryRow>;

export const statementCategorySummaryResponse = z.object({
  /** Purchase side first, then sales side; the largest net first. */
  data: z.array(statementCategoryRow),
  sides: z.object({ purchase: statementCategoryTotals, sales: statementCategoryTotals }),
  /** Lines nobody has put in a group yet. */
  notGrouped: statementCategoryTotals,
  totals: statementCategoryTotals,
  bankAccount: z.object({ id: uuid, name: z.string() }).nullable(),
  meta: reportMeta,
});
export type StatementCategorySummaryResponse = z.infer<typeof statementCategorySummaryResponse>;

// ------------------------------------------------- interest and charges summary

export const INTEREST_LEDGERS_MAX = 200;

export const interestChargesSummaryQuery = range.extend({
  /** Comma-separated in a query string; without it the ledgers are picked by name. */
  ledgerIds: z
    .string()
    .transform((v) => [...new Set(v.split(',').map((s) => s.trim()).filter(Boolean))])
    .pipe(z.array(uuid).min(1).max(INTEREST_LEDGERS_MAX))
    .optional(),
});
export type InterestChargesSummaryQuery = z.infer<typeof interestChargesSummaryQuery>;

export const interestChargesRow = z.object({
  ledgerId: uuid,
  name: z.string(),
  groupName: z.string(),
  debit: money,
  credit: money,
  /** Paid: debit less credit. Received: credit less debit. */
  net: money,
});
export type InterestChargesRow = z.infer<typeof interestChargesRow>;

const interestSection = z.object({ rows: z.array(interestChargesRow), debit: money, credit: money, net: money });
export type InterestChargesSection = z.infer<typeof interestSection>;

export const interestChargesSummaryResponse = z.object({
  paid: interestSection,
  received: interestSection,
  /** True when the ledgers were picked by name, false when the caller chose them. */
  selectedByName: z.boolean(),
  /** Every income and expense ledger the caller could choose; `selected` marks the ones in this report. */
  ledgers: z.array(z.object({ id: uuid, name: z.string(), groupName: z.string(), selected: z.boolean() })),
  meta: reportMeta,
});
export type InterestChargesSummaryResponse = z.infer<typeof interestChargesSummaryResponse>;
