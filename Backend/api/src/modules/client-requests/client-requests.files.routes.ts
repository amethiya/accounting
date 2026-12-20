import { clientRequestFileContentQuery, clientRequestFileListResponse, clientRequestFileParams, clientRequestDetailView, clientRequestIdParams } from '@books/shared';

import { companyGuard } from './client-requests.controller.js';
import * as controller from './client-requests.files.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Files on a client request (T-1802), under `/api/v1/client-requests/:id/files`, `X-Company-Id` required. Keys are the
 * existing `tasks.*` ones, written literally at each call site (a route without one denies): `tasks.edit` to upload
 * or remove, `tasks.view` to list or download. Side, state, ownership and visibility rules are in the service.
 */
export const clientRequestFilesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['client-requests'];
  const preValidation = companyGuard;

  app.post(
    '/client-requests/:id/files',
    {
      config: { requiredPermission: 'tasks.edit' },
      preValidation,
      schema: { tags, consumes: ['multipart/form-data'], params: clientRequestIdParams, response: { 201: clientRequestDetailView } },
    },
    controller.upload,
  );
  app.get(
    '/client-requests/:id/files',
    { config: { requiredPermission: 'tasks.view' }, preValidation, schema: { tags, params: clientRequestIdParams, response: { 200: clientRequestFileListResponse } } },
    controller.list,
  );
  app.get(
    '/client-requests/:id/files/:fileId/content',
    { config: { requiredPermission: 'tasks.view' }, preValidation, schema: { tags, params: clientRequestFileParams, querystring: clientRequestFileContentQuery } },
    controller.content,
  );
  app.delete(
    '/client-requests/:id/files/:fileId',
    { config: { requiredPermission: 'tasks.edit' }, preValidation, schema: { tags, params: clientRequestFileParams } },
    controller.remove,
  );
};
