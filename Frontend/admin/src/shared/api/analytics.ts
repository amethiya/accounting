import { platformAnalyticsOverviewView, platformAnalyticsTrendsView } from '@books/shared';
import type { PlatformAnalyticsOverviewView, PlatformAnalyticsTrendsView, PlatformAnalyticsWindow } from '@books/shared';

import { apiFetch } from './client.js';

/** `GET /api/v1/platform/analytics/overview` (T-2704), validated against the shared schema. Counts only, no money. */
export async function getAnalyticsOverview(signal?: AbortSignal): Promise<PlatformAnalyticsOverviewView> {
  const raw = await apiFetch<unknown>('/platform/analytics/overview', signal ? { signal } : {});
  return platformAnalyticsOverviewView.parse(raw);
}

/** `GET /api/v1/platform/analytics/trends?window=` (T-2704). */
export async function getAnalyticsTrends(window: PlatformAnalyticsWindow, signal?: AbortSignal): Promise<PlatformAnalyticsTrendsView> {
  const raw = await apiFetch<unknown>(`/platform/analytics/trends?window=${window}`, signal ? { signal } : {});
  return platformAnalyticsTrendsView.parse(raw);
}

export type { PlatformAnalyticsOverviewView, PlatformAnalyticsTrendsView, PlatformAnalyticsWindow };
