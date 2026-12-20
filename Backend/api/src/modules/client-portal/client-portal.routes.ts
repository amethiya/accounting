import { clientHomeView } from '@books/shared';

import * as controller from './client-portal.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Client portal (T-1804), under `/api/v1/client-portal`, `X-Company-Id` required. Declared `company.view` (every
 * company and firm role holds it); the service computes each section only when the caller holds its keys.
 */
export const clientPortalRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/client-portal/home',
    { config: { requiredPermission: 'company.view' }, preValidation: controller.companyGuard, schema: { tags: ['client-portal'], response: { 200: clientHomeView } } },
    controller.home,
  );
};
