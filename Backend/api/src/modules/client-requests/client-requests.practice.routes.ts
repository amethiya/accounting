import {
  practiceClientRequestClientsResponse,
  practiceClientRequestListQuery,
  practiceClientRequestListResponse,
  practiceClientRequestSummaryView,
} from '@books/shared';

import * as controller from './client-requests.practice.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Practice cross-client requests (T-1803), under `/api/v1/practice/client-requests`, `X-Scope: ca_firm:<id>`
 * required, read-only. The route key `tasks.view` is necessary, never sufficient: the service adds the staff rule and
 * the link filter, and RLS sits underneath. The firm guard is a `preValidation` hook so any other scope gets a typed
 * 403 before the query is parsed.
 */
export const clientRequestsPracticeRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['practice'];
  const preValidation = controller.firmGuard;

  app.get(
    '/practice/client-requests',
    { config: { requiredPermission: 'tasks.view' }, preValidation, schema: { tags, summary: "The firm's cross-client requests", querystring: practiceClientRequestListQuery, response: { 200: practiceClientRequestListResponse } } },
    controller.list,
  );
  app.get(
    '/practice/client-requests/summary',
    { config: { requiredPermission: 'tasks.view' }, preValidation, schema: { tags, summary: 'Counts for the practice home and nav badge', response: { 200: practiceClientRequestSummaryView } } },
    controller.summary,
  );
  app.get(
    '/practice/client-requests/clients',
    { config: { requiredPermission: 'tasks.view' }, preValidation, schema: { tags, summary: 'Client facet: reachable clients with open requests', response: { 200: practiceClientRequestClientsResponse } } },
    controller.clients,
  );
};
