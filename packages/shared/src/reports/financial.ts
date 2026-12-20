import { z } from 'zod';

import { reportMeta } from './common.js';
import { ledgerNature } from '../masters/ledger-groups.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-1704 - Profit & Loss and Balance Sheet, with periodic (Tally-style) stock: opening and closing stock are
 * computed lines from the inventory valuation, never posted. Money is a decimal string; every row carries one
 * amount per column (`amounts[i]` belongs to `columns[i]`). Section amounts are magnitudes on the row's natural
 * side (they can be negative for a contra balance); `grossProfit` and `netProfit` are signed (positive = profit).
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);
const boolString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

/** D4: `columns=monthly` returns at most this many month columns (a financial year has 12). */
export const PNL_MAX_MONTH_COLUMNS = 12;

export const profitAndLossQuery = z.object({
  dateFrom: isoDate,
  dateTo: isoDate,
  columns: z.enum(['total', 'monthly']).default('total'),
  showZero: boolString,
});
export type ProfitAndLossQuery = z.infer<typeof profitAndLossQuery>;

export const balanceSheetQuery = z.object({
  asOf: isoDate,
  compareAsOf: isoDate.optional(),
  showZero: boolString,
});
export type BalanceSheetQuery = z.infer<typeof balanceSheetQuery>;

export const FINANCIAL_FINANCIAL_FINANCIAL_STATEMENT_ROW_KINDS = ['group', 'ledger', 'stock', 'synthetic'] as const;

export const financialStatementRow = z.object({
  kind: z.enum(FINANCIAL_FINANCIAL_FINANCIAL_STATEMENT_ROW_KINDS),
  id: z.string(),
  parentId: z.string().nullable(),
  /** The group or ledger name; for a computed row the English fallback of `labelKey`. */
  name: z.string(),
  /** Set on computed rows (`stock`, `synthetic`): the web and the exports translate it. */
  labelKey: z.string().optional(),
  depth: z.number().int(),
  nature: ledgerNature,
  /** Drill-down: the web opens the ledger statement for this ledger. */
  ledgerId: z.string().uuid().optional(),
  amounts: z.array(z.string()),
});
export type FinancialStatementRow = z.infer<typeof financialStatementRow>;

export const financialStatementColumn = z.object({ key: z.string(), dateFrom: z.string(), dateTo: z.string() });
export type FinancialStatementColumn = z.infer<typeof financialStatementColumn>;

const statementSide = z.object({
  debit: z.array(financialStatementRow),
  credit: z.array(financialStatementRow),
  debitTotal: z.array(z.string()),
  creditTotal: z.array(z.string()),
});

export const profitAndLossResponse = z.object({
  meta: reportMeta,
  range: z.object({ dateFrom: z.string(), dateTo: z.string(), fyLabel: z.string() }),
  columns: z.array(financialStatementColumn),
  trading: statementSide,
  grossProfit: z.array(z.string()),
  pnl: statementSide,
  netProfit: z.array(z.string()),
  stock: z.object({ opening: z.array(z.string()), closing: z.array(z.string()), costMissingCount: z.number().int() }),
});
export type ProfitAndLossResponse = z.infer<typeof profitAndLossResponse>;

export const balanceSheetResponse = z.object({
  meta: reportMeta,
  /** `dateFrom` is the start of the financial year that holds `dateTo` (the as-on date). */
  columns: z.array(financialStatementColumn),
  liabilities: z.array(financialStatementRow),
  assets: z.array(financialStatementRow),
  profitAndLoss: z.object({ previousYears: z.array(z.string()), currentPeriod: z.array(z.string()) }),
  /** Signed, debit positive (a negative amount is a credit). `null` when it is zero in every column. */
  openingDifference: z.object({ side: z.enum(['dr', 'cr']), amounts: z.array(z.string()) }).nullable(),
  totals: z.object({ liabilities: z.array(z.string()), assets: z.array(z.string()) }),
  stock: z.object({ closing: z.array(z.string()), costMissingCount: z.number().int() }),
  balanced: z.boolean(),
});
export type BalanceSheetResponse = z.infer<typeof balanceSheetResponse>;
