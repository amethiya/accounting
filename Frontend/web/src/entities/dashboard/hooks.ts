import type { BusinessChartKey, DashboardChartKey, DashboardName, DashboardPeriodKey, PracticeChartKey, UpdateDashboardLayoutBody } from '@books/shared';
import { PRACTICE_CHART_KEYS } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  getBusinessAlerts,
  getBusinessChart,
  getBusinessGst,
  getBusinessSummary,
  getBusinessTop,
  getBusinessTrends,
  getDashboardLayout,
  getPracticeChart,
  getPracticeDashboard,
  saveDashboardLayout,
} from './api.js';
import { dashboardKeys } from './keys.js';
import { useCompanyKey } from '../../shared/hooks/useCompanyKey.js';

const STALE_MS = 60_000;

/** The six KPI figures and ageing for one period; the previous period comes back in the same response. */
export function useBusinessSummary(period: DashboardPeriodKey) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: dashboardKeys.summary(companyKey, period),
    queryFn: () => getBusinessSummary(period),
    enabled: companyKey !== '',
    staleTime: STALE_MS,
    retry: false,
  });
}

/** Monthly sales, purchases and expenses for the trend chart. */
export function useBusinessTrends(months: 6 | 12, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: dashboardKeys.trends(companyKey, months),
    queryFn: () => getBusinessTrends(months),
    enabled: enabled && companyKey !== '',
    staleTime: STALE_MS,
    retry: false,
  });
}

/** Top five customers, items, suppliers and expense categories for the period (shared by two cards through one query). */
export function useBusinessTop(period: DashboardPeriodKey, limit = 5) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: dashboardKeys.top(companyKey, period, limit),
    queryFn: () => getBusinessTop(period, limit),
    enabled: companyKey !== '',
    staleTime: STALE_MS,
    retry: false,
  });
}

/** Server-side alert counts for the Needs attention row: one request for every count. */
export function useBusinessAlerts() {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: dashboardKeys.alerts(companyKey),
    queryFn: getBusinessAlerts,
    enabled: companyKey !== '',
    staleTime: STALE_MS,
    retry: false,
  });
}

/** The GST liability snapshot. `enabled` is the caller's `gst.view` check, so nothing is requested without it. */
export function useBusinessGst(enabled: boolean) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: dashboardKeys.gst(companyKey),
    queryFn: getBusinessGst,
    enabled: enabled && companyKey !== '',
    staleTime: STALE_MS,
    retry: false,
  });
}

/** The accountant's morning view in one request: review, requests and client health. The firm comes from the tenant context. */
export function usePracticeDashboard(firmId: string | null) {
  return useQuery({
    queryKey: dashboardKeys.practice(firmId ?? ''),
    queryFn: ({ signal }) => getPracticeDashboard(firmId as string, signal),
    enabled: firmId !== null,
    staleTime: STALE_MS,
    retry: false,
  });
}

const isPracticeChart = (key: DashboardChartKey): key is PracticeChartKey => (PRACTICE_CHART_KEYS as readonly string[]).includes(key);

/** One dashboard chart. A company's charts follow the acting company; a firm's own charts need its `firmId`. */
export function useDashboardChart(key: DashboardChartKey, { period, firmId = null }: { period: DashboardPeriodKey; firmId?: string | null | undefined }, enabled: boolean) {
  const companyKey = useCompanyKey();
  const forFirm = isPracticeChart(key);
  return useQuery({
    queryKey: forFirm ? dashboardKeys.practiceChart(firmId ?? '', key) : dashboardKeys.businessChart(companyKey, key as BusinessChartKey, period),
    queryFn: () => (forFirm ? getPracticeChart(firmId as string, key) : getBusinessChart(key as BusinessChartKey, period)),
    enabled: enabled && (forFirm ? firmId !== null : companyKey !== ''),
    staleTime: STALE_MS,
    retry: false,
  });
}

/** Which cards this person sees on a dashboard, in their order. */
export function useDashboardLayout(dashboard: DashboardName) {
  return useQuery({ queryKey: dashboardKeys.layout(dashboard), queryFn: () => getDashboardLayout(dashboard), staleTime: STALE_MS, retry: false });
}

export function useSaveDashboardLayout(dashboard: DashboardName) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateDashboardLayoutBody) => saveDashboardLayout(dashboard, body),
    onSuccess: (saved) => queryClient.setQueryData(dashboardKeys.layout(dashboard), saved),
  });
}
