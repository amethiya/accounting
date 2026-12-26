import { businessAlertsView, businessGstSnapshotView, businessTopQuery, businessTopView, tickerView } from '@books/shared';

import * as controller from './dashboard.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Business dashboard insights (T-2702), under `/api/v1/dashboard/business`. `top` and `alerts` use route key
 * `company.view` with per-section keys applied in the service; `gst` needs `gst.view`. No route takes a company id.
 */
export const dashboardInsightsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['dashboard'];
  const preValidation = controller.companyGuard;

  app.get(
    '/dashboard/business/top',
    { config: { requiredPermission: 'company.view' }, preValidation, schema: { tags, querystring: businessTopQuery, response: { 200: businessTopView } } },
    controller.getBusinessTop,
  );

  app.get(
    '/dashboard/business/alerts',
    { config: { requiredPermission: 'company.view' }, preValidation, schema: { tags, response: { 200: businessAlertsView } } },
    controller.getBusinessAlerts,
  );

  app.get(
    '/dashboard/business/gst',
    { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, response: { 200: businessGstSnapshotView } } },
    controller.getBusinessGst,
  );

  app.get(
    '/dashboard/ticker',
    { config: { requiredPermission: 'company.view' }, preValidation, schema: { tags, response: { 200: tickerView } } },
    controller.getTicker,
  );
};
