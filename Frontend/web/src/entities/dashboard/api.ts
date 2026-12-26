import type {
  BusinessAlertsView,
  BusinessChartKey,
  BusinessGstSnapshotView,
  BusinessSummaryView,
  BusinessTopView,
  BusinessTrendsView,
  DashboardChartView,
  DashboardLayoutView,
  DashboardName,
  DashboardPeriodKey,
  PracticeChartKey,
  PracticeDashboardView,
  TickerView,
  UpdateDashboardLayoutBody,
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

/** `GET /dashboard/ticker` (T-6709): the moving strip's figures, already cut to what this person may see. */
export function getTicker(signal?: AbortSignal): Promise<TickerView> {
  return apiFetch<TickerView>('/dashboard/ticker', { signal });
}

/** `GET /practice/dashboard` (T-2703), always sent in the firm's scope. Requests fields arrive as `null` without `tasks.view`. */
export function getPracticeDashboard(firmId: string, signal?: AbortSignal): Promise<PracticeDashboardView> {
  return apiFetch<PracticeDashboardView>('/practice/dashboard', {
    acting: { kind: 'scope', scopeType: 'ca_firm', scopeId: firmId },
    signal,
  });
}

/** `GET /dashboard/business/charts/:key` (T-2731). `chart` is `null` when the person may not see it. */
export function getBusinessChart(key: BusinessChartKey, period: DashboardPeriodKey): Promise<DashboardChartView> {
  return apiFetch<DashboardChartView>(`/dashboard/business/charts/${key}?period=${period}`);
}

/** `GET /practice/dashboard/charts/:key` (T-2731), in the firm's scope. */
export function getPracticeChart(firmId: string, key: PracticeChartKey): Promise<DashboardChartView> {
  return apiFetch<DashboardChartView>(`/practice/dashboard/charts/${key}`, { acting: { kind: 'scope', scopeType: 'ca_firm', scopeId: firmId } });
}

/** The person's own choice of cards and their order (T-2732). */
export function getDashboardLayout(dashboard: DashboardName): Promise<DashboardLayoutView> {
  return apiFetch<DashboardLayoutView>(`/dashboard/layouts/${dashboard}`, { acting: null });
}

/** Saves the choice; an empty list puts the standard dashboard back. */
export function saveDashboardLayout(dashboard: DashboardName, body: UpdateDashboardLayoutBody): Promise<DashboardLayoutView> {
  return apiFetch<DashboardLayoutView>(`/dashboard/layouts/${dashboard}`, { method: 'PUT', body, acting: null });
}
