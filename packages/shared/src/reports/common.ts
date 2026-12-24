import { z } from 'zod';

import { reportKey } from './catalog.js';

/** T-1701 D8 - the envelope every new report response carries next to its typed data. */
export const reportWarning = z.object({
  code: z.string().min(1).max(60),
  params: z.record(z.string(), z.string()).optional(),
});
export type ReportWarning = z.infer<typeof reportWarning>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const reportMeta = z.object({
  key: reportKey,
  generatedAt: z.string(),
  asOf: isoDate.optional(),
  range: z.object({ from: isoDate, to: isoDate }).optional(),
  currency: z.literal('INR'),
  warnings: z.array(reportWarning),
});
export type ReportMeta = z.infer<typeof reportMeta>;

/** Warning codes (not error reasons; translated on the web). */
export const REPORT_WARNING_CODES = ['REPORTS_STOCK_COST_MISSING', 'REPORTS_STOCK_LEDGER_BALANCE', 'REPORTS_ROWS_TRUNCATED', 'REPORTS_ROUND_OFF_EXCLUDED', 'REPORTS_ASOF_REALLOCATED', 'REPORTS_CASH_FLOW_UNCLASSIFIED_GROUP', 'REPORTS_CASH_FLOW_NO_NON_CASH_LEDGER'] as const;

/** Q-ACC-10 A: the one place a later per-company setting replaces. */
export const AGEING_BUCKETS = [
  { key: 'd0_30', from: 0, to: 30 },
  { key: 'd31_60', from: 31, to: 60 },
  { key: 'd61_90', from: 61, to: 90 },
  { key: 'd90_plus', from: 91, to: null },
] as const;
export type AgeingBucketKey = (typeof AGEING_BUCKETS)[number]['key'];

/** Bucket for a number of days overdue; days at or below 0 (not yet due) fall in the first bucket. */
export function bucketOf(days: number): AgeingBucketKey {
  const d = Math.max(0, Math.floor(days));
  for (const b of AGEING_BUCKETS) {
    if (b.to === null || d <= b.to) return b.key;
  }
  return 'd90_plus';
}
