import { z } from 'zod';

/**
 * T-2704: the platform analytics contracts (Q-DASH-01 A, Q-DASH-02 A). Counts and time series only: no money, no plan
 * or subscription data, no names or emails, nothing read from a company's books.
 */
const count = z.number().int().nonnegative();

export const platformAnalyticsScope = z.enum(['platform', 'partner']);

export const platformAnalyticsOverviewView = z.object({
  scope: platformAnalyticsScope,
  /** Platform scope only. */
  partners: z.object({ total: count, active: count }).nullable(),
  caFirms: z.object({ total: count, active: count }),
  companies: z.object({ total: count, active: count, suspended: count, closed: count, withFirm: count, direct: count }),
  users: z.object({ total: count, active: count, invited: count, suspendedOrDisabled: count, signedInLast30d: count }),
  /** Platform scope only: top 10 partners by company count. */
  topPartners: z.array(z.object({ id: z.string().uuid(), name: z.string(), companies: count, caFirms: count, users: count })).nullable(),
  generatedAt: z.string(),
});
export type PlatformAnalyticsOverviewView = z.infer<typeof platformAnalyticsOverviewView>;

export const platformAnalyticsWindow = z.enum(['30d', '90d', '12m']);
export type PlatformAnalyticsWindow = z.infer<typeof platformAnalyticsWindow>;

export const platformAnalyticsTrendsQuery = z.object({ window: platformAnalyticsWindow.default('90d') });
export type PlatformAnalyticsTrendsQuery = z.infer<typeof platformAnalyticsTrendsQuery>;

export const platformAnalyticsTrendsView = z.object({
  window: platformAnalyticsWindow,
  granularity: z.enum(['day', 'month']),
  /** `YYYY-MM-DD` (day) or `YYYY-MM` (month), Asia/Kolkata, oldest first. */
  buckets: z.array(z.string()),
  newCompanies: z.array(count),
  newCaFirms: z.array(count),
  newUsers: z.array(count),
  /** Null unless the caller has platform scope and `audit.view`. */
  signIns: z.array(count).nullable(),
  activeUsers: z.array(count).nullable(),
  events: z.array(count).nullable(),
  generatedAt: z.string(),
});
export type PlatformAnalyticsTrendsView = z.infer<typeof platformAnalyticsTrendsView>;
