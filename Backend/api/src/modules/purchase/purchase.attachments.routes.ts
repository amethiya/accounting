import {
  purchaseAttachmentContentQuery,
  purchaseAttachmentListResponse,
  purchaseAttachmentParams,
  purchaseAttachmentResponse,
  purchaseIdParams,
} from '@books/shared';

import * as controller from './purchase.attachments.controller.js';
import { companyGuard } from './purchase.documents.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Purchase attachments (T-1406), type-agnostic under `/purchase/documents/:id/attachments`. Every
 * `requiredPermission` is written literally at the call site (a route without one denies). The
 * company comes from the caller's session; `purchase.approve` for removing someone else's file is
 * checked in the service. The upload is multipart with a 10 MB limit enforced while streaming.
 */
export const purchaseAttachmentsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['purchase'];
  const preValidation = companyGuard;

  app.post(
    '/purchase/documents/:id/attachments',
    {
      config: { requiredPermission: 'purchase.edit' },
      preValidation,
      schema: { tags, consumes: ['multipart/form-data'], params: purchaseIdParams, response: { 201: purchaseAttachmentResponse } },
    },
    controller.upload,
  );
  app.get(
    '/purchase/documents/:id/attachments',
    { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, params: purchaseIdParams, response: { 200: purchaseAttachmentListResponse } } },
    controller.list,
  );
  app.get(
    '/purchase/documents/:id/attachments/:attachmentId/content',
    { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, params: purchaseAttachmentParams, querystring: purchaseAttachmentContentQuery } },
    controller.content,
  );
  app.delete(
    '/purchase/documents/:id/attachments/:attachmentId',
    { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: purchaseAttachmentParams } },
    controller.remove,
  );
};
