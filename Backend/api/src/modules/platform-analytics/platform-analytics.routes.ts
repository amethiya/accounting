import { platformAnalyticsOverviewView, platformAnalyticsTrendsQuery, platformAnalyticsTrendsView } from '@books/shared';

import * as controller from './platform-analytics.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-2704: counts-only platform analytics for the admin portal (Q-DASH-01 A, Q-DASH-02 A). No revenue, no books. */
export const platformAnalyticsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['platform'];

  app.get(
    '/platform/analytics/overview',
    { config: { requiredPermission: 'company.view' }, schema: { tags, summary: 'Platform or partner tenant and user counts', response: { 200: platformAnalyticsOverviewView } } },
    controller.getOverview,
  );
  app.get(
    '/platform/analytics/trends',
    {
      config: { requiredPermission: 'company.view' },
      schema: { tags, summary: 'Growth and activity time series', querystring: platformAnalyticsTrendsQuery, response: { 200: platformAnalyticsTrendsView } },
    },
    controller.getTrends,
  );
};
