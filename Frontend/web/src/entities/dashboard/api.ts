import type {
  BusinessAlertsView,
  BusinessGstSnapshotView,
  BusinessSummaryView,
  BusinessTopView,
  BusinessTrendsView,
  DashboardPeriodKey,
  PracticeDashboardView,
} from '@books/shared';

import { apiFetch } from '../../shared/api/client.js';

/** `GET /dashboard/business/summary?period=` (T-2701). A tile the caller may not see arrives as `null`. */
export function getBusinessSummary(period: DashboardPeriodKey): Promise<BusinessSummaryView> {
  return apiFetch<BusinessSummaryView>(`/dashboard/business/summary?period=${encodeURIComponent(period)}`);
}

/** `GET /dashboard/business/trends?months=` (T-2701). */
export function getBusinessTrends(months: 6 | 12): Promise<BusinessTrendsView> {
  return apiFetch<BusinessTrendsView>(`/dashboard/business/trends?months=${months}`);
}

/** `GET /dashboard/business/top?period=&limit=` (T-2702): top customers, items, suppliers and expense categories. */
export function getBusinessTop(period: DashboardPeriodKey, limit: number): Promise<BusinessTopView> {
  return apiFetch<BusinessTopView>(`/dashboard/business/top?period=${encodeURIComponent(period)}&limit=${limit}`);
}

/** `GET /dashboard/business/alerts` (T-2702): overdue, due this week, low stock and unreconciled counts. */
export function getBusinessAlerts(): Promise<BusinessAlertsView> {
  return apiFetch<BusinessAlertsView>('/dashboard/business/alerts');
}

/** `GET /dashboard/business/gst` (T-2702): this return period's liability snapshot, or `registered: false`. */
export function getBusinessGst(): Promise<BusinessGstSnapshotView> {
  return apiFetch<BusinessGstSnapshotView>('/dashboard/business/gst');
}

/** `GET /practice/dashboard` (T-2703), always sent in the firm's scope. Requests fields arrive as `null` without `tasks.view`. */
export function getPracticeDashboard(firmId: string, signal?: AbortSignal): Promise<PracticeDashboardView> {
  return apiFetch<PracticeDashboardView>('/practice/dashboard', {
    acting: { kind: 'scope', scopeType: 'ca_firm', scopeId: firmId },
    signal,
  });
}
