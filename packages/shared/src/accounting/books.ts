import { z } from 'zod';

import { voucherLineView, voucherSummaryView, voucherType } from './vouchers.js';
import { paginated } from '../pagination.js';
import { reportMeta } from '../reports/common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-0802 — the three books an accountant opens every day: the day book, a
 * ledger statement with a running balance, and the trial balance. Money is a
 * decimal string; a balance is an unsigned amount plus its side.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);

export const DAY_BOOK_MAX_DAYS = 366;

export const balanceView = z.object({ amount: z.string(), side: z.enum(['dr', 'cr']) });
export type BalanceView = z.infer<typeof balanceView>;

const ledgerNature = z.enum(['asset', 'liability', 'income', 'expense']);

// ------------------------------------------------------------------ day book

export const dayBookQuery = z.object({
  dateFrom: isoDate,
  dateTo: isoDate,
  type: voucherType.optional(),
  includeVoided: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type DayBookQuery = z.infer<typeof dayBookQuery>;

export const dayBookRow = voucherSummaryView.extend({ lines: z.array(voucherLineView) });
export const dayBookResponse = paginated(dayBookRow).extend({
  totals: z.object({ debit: z.string(), credit: z.string() }),
});
export type DayBookResponse = z.infer<typeof dayBookResponse>;

// --------------------------------------------------------- ledger statement

export const ledgerStatementQuery = z.object({
  dateFrom: isoDate,
  dateTo: isoDate,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type LedgerStatementQuery = z.infer<typeof ledgerStatementQuery>;

export const ledgerStatementRow = z.object({
  voucherId: z.string().uuid(),
  date: z.string(),
  type: voucherType,
  number: z.string().nullable(),
  counterLedgers: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
  counterLedgerCount: z.number().int(),
  narration: z.string().nullable(),
  debit: z.string(),
  credit: z.string(),
  balance: balanceView,
});

export const ledgerStatementResponse = paginated(ledgerStatementRow).extend({
  ledger: z.object({ id: z.string().uuid(), name: z.string(), groupName: z.string(), nature: ledgerNature }),
  opening: balanceView,
  closing: balanceView,
  totals: z.object({ debit: z.string(), credit: z.string() }),
  pageOpening: balanceView,
});
export type LedgerStatementResponse = z.infer<typeof ledgerStatementResponse>;

// ---------------------------------------------------------- ledger balances

export const LEDGER_BALANCE_SORTS = ['name', 'group'] as const;

export const ledgerBalancesQuery = z.object({
  asOf: isoDate,
  groupId: z.string().uuid().optional(),
  search: z.string().trim().min(1).optional(),
  nonZeroOnly: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  sort: z
    .string()
    .regex(/^[a-zA-Z0-9_.]+:(asc|desc)$/)
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type LedgerBalancesQuery = z.infer<typeof ledgerBalancesQuery>;

export const ledgerBalanceRow = z.object({
  ledgerId: z.string().uuid(),
  name: z.string(),
  groupId: z.string().uuid(),
  groupName: z.string(),
  nature: ledgerNature,
  balance: balanceView,
});
export const ledgerBalancesResponse = paginated(ledgerBalanceRow);
export type LedgerBalancesResponse = z.infer<typeof ledgerBalancesResponse>;

// ------------------------------------------------------------ trial balance

export const trialBalanceQuery = z.object({
  dateFrom: isoDate,
  dateTo: isoDate,
  view: z.enum(['group', 'ledger']).default('group'),
  showZero: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});
export type TrialBalanceQuery = z.infer<typeof trialBalanceQuery>;

/** Fixed id of the computed stock row (uuid-shaped so old clients keep parsing the row). */
export const TRIAL_BALANCE_STOCK_ROW_ID = '00000000-0000-4000-8000-000000000001';

export const trialBalanceRow = z.object({
  /** T-1704 D6: `stock` is the computed opening-stock line (never posted); its id is the fixed `TRIAL_BALANCE_STOCK_ROW_ID`. */
  kind: z.enum(['group', 'ledger', 'stock']),
  id: z.string().uuid(),
  parentId: z.string().uuid().nullable(),
  name: z.string(),
  depth: z.number().int(),
  nature: ledgerNature,
  opening: balanceView,
  debit: z.string(),
  credit: z.string(),
  closing: balanceView,
});

export const trialBalanceResponse = z.object({
  range: z.object({ dateFrom: z.string(), dateTo: z.string(), fyLabel: z.string() }),
  rows: z.array(trialBalanceRow),
  synthetic: z.object({ openingDifference: balanceView.nullable(), profitLossPriorYears: balanceView.nullable() }),
  totals: z.object({
    openingDr: z.string(),
    openingCr: z.string(),
    debit: z.string(),
    credit: z.string(),
    closingDr: z.string(),
    closingCr: z.string(),
  }),
  balanced: z.boolean(),
  /** T-1704 D6, additive: opening stock (in the report), closing stock (for information) and cost-missing items. */
  stock: z.object({ opening: z.string(), closing: z.string(), costMissingCount: z.number().int() }).optional(),
  /** T-1704 D7/D8, additive: stock warnings. */
  meta: reportMeta.optional(),
});
export type TrialBalanceResponse = z.infer<typeof trialBalanceResponse>;
