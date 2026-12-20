import type { PlatformAnalyticsOverviewView, PlatformAnalyticsTrendsView, PlatformAnalyticsWindow } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-2704 D2: the scope switch (Q-DASH-02 A). `partnerId` null = platform-wide; otherwise only that partner's tree.
 * Whether the activity series may be shown is decided by the controller (platform scope + `audit.view`).
 */
export interface AnalyticsScope {
    kind: 'platform' | 'partner';
    partnerId: string | null;
}
export declare function getOverview(client: PoolClient, scope: AnalyticsScope): Promise<PlatformAnalyticsOverviewView>;
export declare function getTrends(client: PoolClient, scope: AnalyticsScope, window: PlatformAnalyticsWindow, includeActivity: boolean): Promise<PlatformAnalyticsTrendsView>;
