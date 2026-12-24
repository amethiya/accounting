import { z } from 'zod';

import { DASHBOARD_DEFAULT_PERIOD, dashboardPeriodKey } from './common.js';

/**
 * T-2731 - the dashboard charts. Every chart answers in the SAME shape (`dashboardChart`), so a new chart is one key here,
 * one loader on the server (`dashboard.charts.service.ts`) and one line in the web list (`widgets/dashboard-charts/charts.ts`).
 */

/** Charts of one company's books. */
export const BUSINESS_CHART_KEYS = [
  'salesVsLastYear',
  'profitByMonth',
  'moneyInOut',
  'moneyDue',
  'cashPlan',
  'topCustomers',
  'slowPayers',
  'gstByMonth',
  'salesByState',
  'paymentModes',
  'stockValue',
] as const;
export const businessChartKey = z.enum(BUSINESS_CHART_KEYS);
export type BusinessChartKey = z.infer<typeof businessChartKey>;

/** Charts of an accounting firm's own work. */
export const PRACTICE_CHART_KEYS = ['returnsProgress', 'workDue', 'workByPerson', 'documentsApproved', 'busiestClients'] as const;
export const practiceChartKey = z.enum(PRACTICE_CHART_KEYS);
export type PracticeChartKey = z.infer<typeof practiceChartKey>;

export type DashboardChartKey = BusinessChartKey | PracticeChartKey;

export const DASHBOARD_CHART_TOP = 5;
export const DASHBOARD_CHART_WEEKS = 6;
export const DASHBOARD_CHART_MONTHS = 12;
/** Row ids that are not a record: the screen shows its own words for them. */
export const CHART_ROW_OTHERS = 'others';
export const CHART_ROW_OVERDUE = 'overdue';
export const CHART_ROW_UNASSIGNED = 'unassigned';

export const dashboardChart = z.object({
  key: z.string(),
  /** `money` values are decimal strings; `count` values are whole numbers as strings. */
  unit: z.enum(['money', 'count']),
  /** What a row is: a month (`2026-04`), a week (its first day), a named record, or a code the screen translates. */
  axis: z.enum(['month', 'week', 'name', 'code']),
  /** The series in order. One the person may not see is left out. */
  series: z.array(z.string()),
  /** `values` follow `series`. `null` means there is no figure (a month still to come), which is not zero. */
  rows: z.array(z.object({ id: z.string(), name: z.string().nullable(), values: z.array(z.string().nullable()) })),
  from: z.string(),
  to: z.string(),
  generatedAt: z.string(),
});
export type DashboardChart = z.infer<typeof dashboardChart>;

/** `chart` is `null` when the person may not see it, or it does not apply to this company. */
export const dashboardChartView = z.object({ chart: dashboardChart.nullable() });
export type DashboardChartView = z.infer<typeof dashboardChartView>;

export const businessChartParams = z.object({ key: businessChartKey });
export const businessChartQuery = z.object({ period: dashboardPeriodKey.default(DASHBOARD_DEFAULT_PERIOD) });
export type BusinessChartQuery = z.infer<typeof businessChartQuery>;
export const practiceChartParams = z.object({ key: practiceChartKey });
