import {
  businessChartParams,
  businessChartQuery,
  dashboardChartView,
  dashboardLayoutParams,
  dashboardLayoutView,
  practiceChartParams,
  updateDashboardLayoutBody,
} from '@books/shared';

import * as controller from './dashboard.charts.controller.js';
import { companyGuard } from './dashboard.controller.js';
import { firmGuard } from './dashboard.practice.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Dashboard charts (T-2731) and each person's choice of cards (T-2732). A chart needs `company.view`; the service then
 * applies the keys of the reports behind it and answers `chart: null` without them. The choice of cards is the person's own.
 */
export const dashboardChartsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['dashboard'];
  const response = { 200: dashboardChartView };

  app.get(
    '/dashboard/business/charts/:key',
    { config: { requiredPermission: 'company.view' }, preValidation: companyGuard, schema: { tags, params: businessChartParams, querystring: businessChartQuery, response } },
    controller.getBusinessChart,
  );
  app.get(
    '/practice/dashboard/charts/:key',
    { config: { requiredPermission: 'company.view' }, preValidation: firmGuard, schema: { tags, params: practiceChartParams, response } },
    controller.getPracticeChart,
  );

  const own = { config: { selfService: true } };
  app.get('/dashboard/layouts/:dashboard', { ...own, schema: { tags, params: dashboardLayoutParams, response: { 200: dashboardLayoutView } } }, controller.getLayout);
  app.put(
    '/dashboard/layouts/:dashboard',
    { ...own, schema: { tags, params: dashboardLayoutParams, body: updateDashboardLayoutBody, response: { 200: dashboardLayoutView } } },
    controller.saveLayout,
  );
};
