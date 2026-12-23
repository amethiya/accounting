import { practiceYearEndQuery, practiceYearEndResponse } from '@books/shared';

import * as controller from './accounting.year-end.practice.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-2006: the practice year-end board, `/api/v1/practice/year-end/status`, firm scope, read-only. */
export const accountingYearEndPracticeRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/practice/year-end/status',
    {
      config: { requiredPermission: 'company.view' },
      preValidation: controller.firmGuard,
      schema: { tags: ['practice'], summary: "The firm's year-end board", querystring: practiceYearEndQuery, response: { 200: practiceYearEndResponse } },
    },
    controller.status,
  );
};
