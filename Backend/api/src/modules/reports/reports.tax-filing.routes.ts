import {
  interestChargesSummaryQuery,
  interestChargesSummaryResponse,
  statementCategorySummaryQuery,
  statementCategorySummaryResponse,
} from '@books/shared';

import * as controller from './reports.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-2004: the tax-filing support reports. Declared key is the first view key; `reports.access.ts` adds the rest. */
export const reportsTaxFilingRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['reports'];
  const preValidation = controller.companyGuard;

  app.get(
    '/reports/statement-category-summary',
    {
      config: { requiredPermission: 'reports.view' },
      preValidation,
      schema: { tags, querystring: statementCategorySummaryQuery, response: { 200: statementCategorySummaryResponse } },
    },
    controller.makeRunHandler('statement_category_summary'),
  );
  app.get(
    '/reports/interest-charges-summary',
    {
      config: { requiredPermission: 'reports.view' },
      preValidation,
      schema: { tags, querystring: interestChargesSummaryQuery, response: { 200: interestChargesSummaryResponse } },
    },
    controller.makeRunHandler('interest_charges_summary'),
  );
};
