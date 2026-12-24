import type { PlatformAnalyticsOverviewView, PlatformAnalyticsTrendsView, PlatformAnalyticsWindow } from '@books/shared';
import type { PoolClient } from 'pg';

import * as repo from './platform-analytics.repository.js';
import type { SeriesKind } from './platform-analytics.repository.js';

/**
 * T-2704 D2: the scope switch (Q-DASH-02 A). `partnerId` null = platform-wide; otherwise only that partner's tree.
 * Whether the activity series may be shown is decided by the controller (platform scope + `audit.view`).
 */
export interface AnalyticsScope {
  kind: 'platform' | 'partner';
  partnerId: string | null;
}

const TOP_PARTNERS = 10;
const WINDOWS: Record<PlatformAnalyticsWindow, { granularity: repo.Granularity; count: number }> = {
  '30d': { granularity: 'day', count: 30 },
  '90d': { granularity: 'day', count: 90 },
  '12m': { granularity: 'month', count: 12 },
};

export async function getOverview(client: PoolClient, scope: AnalyticsScope): Promise<PlatformAnalyticsOverviewView> {
  const platform = scope.kind === 'platform';
  const [partners, caFirms, companies, users, top] = await Promise.all([
    platform ? repo.partnerCounts(client) : Promise.resolve(null),
    repo.caFirmCounts(client, scope.partnerId),
    repo.companyCounts(client, scope.partnerId),
    repo.userCounts(client, scope.partnerId),
    platform ? repo.topPartners(client, TOP_PARTNERS) : Promise.resolve(null),
  ]);
  return {
    scope: scope.kind,
    partners,
    caFirms,
    companies: { ...companies, direct: companies.total - companies.withFirm },
    users,
    topPartners: top,
    generatedAt: new Date().toISOString(),
  };
}

export async function getTrends(
  client: PoolClient,
  scope: AnalyticsScope,
  window: PlatformAnalyticsWindow,
  includeActivity: boolean,
): Promise<PlatformAnalyticsTrendsView> {
  const { granularity, count } = WINDOWS[window];
  const b = await repo.buckets(client, granularity, count);
  const fill = async (kind: SeriesKind): Promise<number[]> => {
    const sparse = await repo.series(client, kind, granularity, b.start, scope.partnerId);
    return b.labels.map((l) => sparse.get(l) ?? 0);
  };
  // Sequential on one connection: a pg client runs one query at a time.
  const newCompanies = await fill('newCompanies');
  const newCaFirms = await fill('newCaFirms');
  const newUsers = await fill('newUsers');
  const signIns = includeActivity ? await fill('signIns') : null;
  const activeUsers = includeActivity ? await fill('activeUsers') : null;
  const events = includeActivity ? await fill('events') : null;
  return { window, granularity, buckets: b.labels, newCompanies, newCaFirms, newUsers, signIns, activeUsers, events, generatedAt: new Date().toISOString() };
}
