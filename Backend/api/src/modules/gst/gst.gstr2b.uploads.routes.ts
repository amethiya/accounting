import {
  gst2bRowListQuery,
  gst2bRowListResponse,
  gst2bUploadIdParams,
  gst2bUploadListQuery,
  gst2bUploadListResponse,
  gst2bUploadView,
} from '@books/shared';

import * as controller from './gst.gstr2b.uploads.controller.js';
import { companyGuard } from './gst.settings.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * GSTR-2B uploads (T-1905), under `/api/v1/gst/gstr2b/uploads`. Every `requiredPermission` is written literally at
 * the call site. The company comes from the session, never the client. The upload is multipart (25 MB JSON / 10 MB
 * xlsx, enforced while streaming).
 */
export const gstGstr2bUploadsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['gst'];
  const preValidation = companyGuard;

  app.post(
    '/gst/gstr2b/uploads',
    { config: { requiredPermission: 'gst.create' }, preValidation, schema: { tags, consumes: ['multipart/form-data'], response: { 202: gst2bUploadView } } },
    controller.upload,
  );
  app.get(
    '/gst/gstr2b/uploads',
    { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, querystring: gst2bUploadListQuery, response: { 200: gst2bUploadListResponse } } },
    controller.list,
  );
  app.get(
    '/gst/gstr2b/uploads/:id',
    { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, params: gst2bUploadIdParams, response: { 200: gst2bUploadView } } },
    controller.get,
  );
  app.get(
    '/gst/gstr2b/uploads/:id/rows',
    {
      config: { requiredPermission: 'gst.view' },
      preValidation,
      schema: { tags, params: gst2bUploadIdParams, querystring: gst2bRowListQuery, response: { 200: gst2bRowListResponse } },
    },
    controller.listRows,
  );
  app.post(
    '/gst/gstr2b/uploads/:id/discard',
    { config: { requiredPermission: 'gst.delete' }, preValidation, schema: { tags, params: gst2bUploadIdParams, response: { 200: gst2bUploadView } } },
    controller.discard,
  );
  app.post(
    '/gst/gstr2b/uploads/:id/retry',
    { config: { requiredPermission: 'gst.create' }, preValidation, schema: { tags, params: gst2bUploadIdParams, response: { 202: gst2bUploadView } } },
    controller.retry,
  );
};
