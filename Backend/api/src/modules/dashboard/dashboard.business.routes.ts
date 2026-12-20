import { businessSummaryQuery, businessSummaryView, businessTrendsQuery, businessTrendsView } from '@books/shared';

import * as controller from './dashboard.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Business dashboard (T-2701), under `/api/v1/dashboard/business`. Route key `company.view` (every member holds
 * it); the per-tile report keys are applied in the service (`dashboard.access.ts`). No route takes a company id.
 */
export const dashboardBusinessRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['dashboard'];
  const preValidation = controller.companyGuard;

  app.get(
    '/dashboard/business/summary',
    { config: { requiredPermission: 'company.view' }, preValidation, schema: { tags, querystring: businessSummaryQuery, response: { 200: businessSummaryView } } },
    controller.getBusinessSummary,
  );

  app.get(
    '/dashboard/business/trends',
    { config: { requiredPermission: 'company.view' }, preValidation, schema: { tags, querystring: businessTrendsQuery, response: { 200: businessTrendsView } } },
    controller.getBusinessTrends,
  );
};
