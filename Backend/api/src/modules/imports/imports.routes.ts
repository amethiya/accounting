import {
  bookImportIdParams,
  bookImportListQuery,
  bookImportListResponse,
  bookImportRowsQuery,
  bookImportRowsResponse,
  bookImportView,
  confirmBookImportBody,
  importPurposeQuery,
  undoBookImportBody,
  updateBookImportMappingBody,
} from '@books/shared';

import * as controller from './imports.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Book imports (T-2101, M15), under `/api/v1/imports/books`. Every `requiredPermission` is written literally at the call
 * site. Confirm needs `accounting.approve` and undo `accounting.delete`: the keys posting and voiding an entry need.
 */
export const importsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['imports'];
  const preValidation = controller.companyGuard;
  const params = bookImportIdParams;

  app.post(
    '/imports/books',
    { config: { requiredPermission: 'imports.create' }, preValidation, schema: { tags, consumes: ['multipart/form-data'], querystring: importPurposeQuery, response: { 202: bookImportView } } },
    controller.upload,
  );
  app.get(
    '/imports/books',
    { config: { requiredPermission: 'imports.view' }, preValidation, schema: { tags, querystring: bookImportListQuery, response: { 200: bookImportListResponse } } },
    controller.list,
  );
  app.get('/imports/books/:id', { config: { requiredPermission: 'imports.view' }, preValidation, schema: { tags, params, response: { 200: bookImportView } } }, controller.get);
  app.get(
    '/imports/books/:id/rows',
    { config: { requiredPermission: 'imports.view' }, preValidation, schema: { tags, params, querystring: bookImportRowsQuery, response: { 200: bookImportRowsResponse } } },
    controller.listRows,
  );
  app.put(
    '/imports/books/:id/mapping',
    { config: { requiredPermission: 'imports.edit' }, preValidation, schema: { tags, params, body: updateBookImportMappingBody, response: { 202: bookImportView } } },
    controller.updateMapping,
  );
  app.post(
    '/imports/books/:id/confirm',
    { config: { requiredPermission: 'accounting.approve' }, preValidation, schema: { tags, params, body: confirmBookImportBody, response: { 202: bookImportView } } },
    controller.confirm,
  );
  app.post(
    '/imports/books/:id/discard',
    { config: { requiredPermission: 'imports.edit' }, preValidation, schema: { tags, params, response: { 200: bookImportView } } },
    controller.discard,
  );
  app.post(
    '/imports/books/:id/undo',
    { config: { requiredPermission: 'accounting.delete' }, preValidation, schema: { tags, params, body: undoBookImportBody, response: { 202: bookImportView } } },
    controller.undo,
  );
};
