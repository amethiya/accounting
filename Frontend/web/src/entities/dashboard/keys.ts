import type { BusinessChartKey, DashboardName, DashboardPeriodKey, PracticeChartKey } from '@books/shared';

/** Every key carries the active-company segment (HANDOFF 9.8), read from the tenant context by the hooks. */
export const dashboardKeys = {
  summary: (companyKey: string, period: DashboardPeriodKey) => ['dashboard', companyKey, 'business-summary', period] as const,
  trends: (companyKey: string, months: 6 | 12) => ['dashboard', companyKey, 'business-trends', months] as const,
  top: (companyKey: string, period: DashboardPeriodKey, limit: number) => ['dashboard', companyKey, 'business-top', period, limit] as const,
  alerts: (companyKey: string) => ['dashboard', companyKey, 'business-alerts'] as const,
  gst: (companyKey: string) => ['dashboard', companyKey, 'business-gst'] as const,
  businessChart: (companyKey: string, key: BusinessChartKey, period: DashboardPeriodKey) => ['dashboard', companyKey, 'business-chart', key, period] as const,
  practiceChart: (firmId: string, key: PracticeChartKey) => ['dashboard', 'practice', firmId, 'chart', key] as const,
  /** One choice per person, the same for every company. */
  layout: (dashboard: DashboardName) => ['dashboard', 'layout', dashboard] as const,
  practice: (firmId: string) => ['dashboard', 'practice', firmId] as const,
};
