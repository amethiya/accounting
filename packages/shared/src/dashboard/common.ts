import { z } from 'zod';

/**
 * T-2701 - shared dashboard contracts. Money is a NUMERIC decimal string everywhere (HANDOFF 9.7); a tile the
 * caller may not see is `null`, never zero.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const DASHBOARD_PERIOD_KEYS = ['thisMonth', 'lastMonth', 'thisQuarter', 'thisFy', 'lastFy'] as const;
export const dashboardPeriodKey = z.enum(DASHBOARD_PERIOD_KEYS);
export type DashboardPeriodKey = z.infer<typeof dashboardPeriodKey>;
export const DASHBOARD_DEFAULT_PERIOD: DashboardPeriodKey = 'thisFy';

/** The resolved period and the equivalent period before it (D4). */
export const dashboardPeriodView = z.object({
  key: dashboardPeriodKey,
  from: isoDate,
  to: isoDate,
  previousFrom: isoDate,
  previousTo: isoDate,
});
export type DashboardPeriodView = z.infer<typeof dashboardPeriodView>;

export const signedAmount = z.object({ amount: z.string(), side: z.enum(['dr', 'cr']) });
export type SignedAmount = z.infer<typeof signedAmount>;

/** `changePct` is one decimal place, or null when the previous figure is zero. */
export const changeFigure = z.string().nullable();
export type ChangeFigure = z.infer<typeof changeFigure>;
