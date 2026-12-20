import { practiceDashboardView } from '@books/shared';

import * as controller from './dashboard.practice.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Practice dashboard (T-2703), `GET /api/v1/practice/dashboard`, `X-Scope: ca_firm:<id>` required. Route key `company.view`
 * (the review queue's); the requests section additionally needs `tasks.view` (checked in the service, else `null`).
 */
export const dashboardPracticeRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/practice/dashboard',
    {
      config: { requiredPermission: 'company.view' },
      preValidation: controller.firmGuard,
      schema: { tags: ['dashboard'], summary: "The accountant's morning view", response: { 200: practiceDashboardView } },
    },
    controller.getPracticeDashboard,
  );
};
