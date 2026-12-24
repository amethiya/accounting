import { z } from 'zod';

import { DASHBOARD_DEFAULT_PERIOD, changeFigure, dashboardPeriodKey, dashboardPeriodView, signedAmount } from './common.js';

/** T-2701 - the business (company) dashboard: one summary call and a monthly trend call. */

/** D2: every tile the business dashboard can show. T-2702 / T-2703 add keys. */
export const DASHBOARD_TILE_KEYS = ['sales', 'purchases', 'expenses', 'receivables', 'payables', 'cashBank', 'trendSales', 'trendPurchases', 'trendExpenses',
  'topCustomers',
  'topItems',
  'topSuppliers',
  'expenseCategories',
  'overdueReceivables',
  'overduePayables',
  'dueThisWeekReceivable',
  'dueThisWeekPayable',
  'lowStock',
  'unreconciledBankLines',
  'unassignedStatementLines',
] as const;
export type DashboardTileKey = (typeof DASHBOARD_TILE_KEYS)[number];

const money = z.string();

export const businessSummaryQuery = z.object({
  period: dashboardPeriodKey.default(DASHBOARD_DEFAULT_PERIOD),
});
export type BusinessSummaryQuery = z.infer<typeof businessSummaryQuery>;

const netFigure = z.object({ gross: money, returns: money, net: money, previousNet: money, changePct: changeFigure });
const expenseFigure = z.object({ total: money, previousTotal: money, changePct: changeFigure });
const cashBankFigure = z.object({ cash: signedAmount, bank: signedAmount, total: signedAmount, ledgerCount: z.number().int() });
const buckets = z.object({ d0_30: money, d31_60: money, d61_90: money, d90_plus: money });
const outstandingFigure = z.object({
  openTotal: money,
  notDue: money,
  overdue: money,
  buckets,
  onAccount: money,
  netOutstanding: money,
  partyCount: z.number().int(),
  asOf: z.string(),
});

export const businessSummaryView = z.object({
  period: dashboardPeriodView,
  sales: netFigure.nullable(),
  purchases: netFigure.nullable(),
  expenses: expenseFigure.nullable(),
  cashBank: cashBankFigure.nullable(),
  receivables: outstandingFigure.nullable(),
  payables: outstandingFigure.nullable(),
  generatedAt: z.string(),
});
export type BusinessSummaryView = z.infer<typeof businessSummaryView>;

export const businessTrendsQuery = z.object({
  months: z
    .enum(['6', '12'])
    .default('12')
    .transform((v): 6 | 12 => (v === '6' ? 6 : 12)),
});
export type BusinessTrendsQuery = z.infer<typeof businessTrendsQuery>;

export const businessTrendsView = z.object({
  months: z.array(z.string().regex(/^\d{4}-\d{2}$/)),
  sales: z.array(money).nullable(),
  purchases: z.array(money).nullable(),
  expenses: z.array(money).nullable(),
  basis: z.literal('gross_taxable'),
  generatedAt: z.string(),
});
export type BusinessTrendsView = z.infer<typeof businessTrendsView>;
