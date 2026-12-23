import { fileContentParams, fileContentQuery, fileFoldersView, fileIdParams, fileListQuery, fileListResponse, fileUploadResponse, fileView, updateFileBody } from '@books/shared';

import * as controller from './documents.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { companyGuard } from '../client-requests/client-requests.controller.js';

/**
 * The company file store (T-2601), under `/api/v1/files`, `X-Company-Id` required. No permission key was added: papers
 * of the business follow `accounting.*`; files listed from other modules also need that module's own key (service).
 */
export const documentsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['files'];
  const preValidation = companyGuard;

  app.get('/files', { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, querystring: fileListQuery, response: { 200: fileListResponse } } }, controller.list);
  app.get('/files/folders', { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, response: { 200: fileFoldersView } } }, controller.folders);
  app.post(
    '/files',
    { config: { requiredPermission: 'accounting.create' }, preValidation, schema: { tags, consumes: ['multipart/form-data'], response: { 201: fileUploadResponse } } },
    controller.upload,
  );
  app.get(
    '/files/:source/:id/content',
    { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, params: fileContentParams, querystring: fileContentQuery } },
    controller.content,
  );
  app.put(
    '/files/:id',
    { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, params: fileIdParams, body: updateFileBody, response: { 200: fileView } } },
    controller.update,
  );
  app.delete('/files/:id', { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, params: fileIdParams } }, controller.remove);
};
