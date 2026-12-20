import {
  clientRequestCountsView,
  clientRequestDetailView,
  clientRequestIdParams,
  clientRequestListQuery,
  clientRequestListResponse,
  clientRequestSummaryView,
  createClientRequestBody,
  replyClientRequestBody,
  transitionClientRequestBody,
  updateClientRequestBody,
} from '@books/shared';

import * as controller from './client-requests.controller.js';
import { clientRequestFilesRoutes } from './client-requests.files.routes.js';
import { clientRequestsPracticeRoutes } from './client-requests.practice.routes.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Client requests (T-1801), under `/api/v1/client-requests`, `X-Company-Id` required. Keys are the existing
 * `tasks.*` ones (Q-ROLE-04 A): read `tasks.view`, raise `tasks.create`, reply/resolve/cancel/reopen/edit
 * `tasks.edit`. The side of the caller (client or practice) comes from the admitting assignment, never the client;
 * the service enforces the side, kind, ownership and link-visibility rules. The company guard is a `preValidation`
 * hook so a company-less caller gets 403 before any body is parsed; RLS sits underneath.
 */
export const clientRequestsRoutes: FastifyPluginAsyncZod = async (app) => {
  // T-1803: firm-scope read-only cross-client views (own guard and scope; paths live under /practice).
  await app.register(clientRequestsPracticeRoutes);

  const tags = ['client-requests'];
  const preValidation = controller.companyGuard;
  const params = clientRequestIdParams;

  app.get(
    '/client-requests',
    { config: { requiredPermission: 'tasks.view' }, preValidation, schema: { tags, querystring: clientRequestListQuery, response: { 200: clientRequestListResponse } } },
    controller.list,
  );

  // A static segment, registered before the `:id` routes so it is never captured as an id.
  app.get(
    '/client-requests/counts',
    { config: { requiredPermission: 'tasks.view' }, preValidation, schema: { tags, response: { 200: clientRequestCountsView } } },
    controller.counts,
  );

  app.get(
    '/client-requests/:id',
    { config: { requiredPermission: 'tasks.view' }, preValidation, schema: { tags, params, response: { 200: clientRequestDetailView } } },
    controller.get,
  );

  app.post(
    '/client-requests',
    { config: { requiredPermission: 'tasks.create' }, preValidation, schema: { tags, body: createClientRequestBody, response: { 201: clientRequestDetailView } } },
    controller.create,
  );

  app.put(
    '/client-requests/:id',
    { config: { requiredPermission: 'tasks.edit' }, preValidation, schema: { tags, params, body: updateClientRequestBody, response: { 200: clientRequestSummaryView } } },
    controller.update,
  );

  app.post(
    '/client-requests/:id/messages',
    { config: { requiredPermission: 'tasks.edit' }, preValidation, schema: { tags, params, body: replyClientRequestBody, response: { 201: clientRequestDetailView } } },
    controller.postMessage,
  );

  app.post(
    '/client-requests/:id/resolve',
    { config: { requiredPermission: 'tasks.edit' }, preValidation, schema: { tags, params, body: transitionClientRequestBody, response: { 200: clientRequestDetailView } } },
    controller.resolve,
  );

  app.post(
    '/client-requests/:id/cancel',
    { config: { requiredPermission: 'tasks.edit' }, preValidation, schema: { tags, params, body: transitionClientRequestBody, response: { 200: clientRequestDetailView } } },
    controller.cancel,
  );

  app.post(
    '/client-requests/:id/reopen',
    { config: { requiredPermission: 'tasks.edit' }, preValidation, schema: { tags, params, body: transitionClientRequestBody, response: { 200: clientRequestDetailView } } },
    controller.reopen,
  );

  // T-1802: files on a request (a sub-plugin keeps the multipart handling out of this file).
  await app.register(clientRequestFilesRoutes);
};
