import {
  bounceChequeBody,
  bounceChequePreviewResponse,
  bounceChequeResponse,
  bouncePreviewBody,
  chequeListQuery,
  chequeListResponse,
  chequeRegisterRow,
  markPresentedBody,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './banking.cheques.controller.js';
import { companyGuard } from './banking.documents.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Banking sub-plugin for the cheque register (T-1606), full `/banking/cheques...` paths. Static `cheques` wins over the
 * `/banking/:type` document routes, which only accept receipts and payments. Every `requiredPermission` is written out
 * literally. No route takes a company id from the client.
 */
export const bankingChequesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['banking'];
  const preValidation = companyGuard;

  app.get(
    '/banking/cheques',
    { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, querystring: chequeListQuery, response: { 200: chequeListResponse } } },
    controller.list,
  );
  app.post(
    '/banking/cheques/:documentId/presented',
    {
      config: { requiredPermission: 'banking.edit' },
      preValidation,
      schema: { tags, params: z.object({ documentId: z.string().uuid() }), body: markPresentedBody, response: { 200: z.object({ cheque: chequeRegisterRow }) } },
    },
    controller.markPresented,
  );
  const params = z.object({ documentId: z.string().uuid() });
  app.post(
    '/banking/cheques/:documentId/bounce/preview',
    { config: { requiredPermission: 'banking.approve' }, preValidation, schema: { tags, params, body: bouncePreviewBody, response: { 200: bounceChequePreviewResponse } } },
    controller.previewBounce,
  );
  app.post(
    '/banking/cheques/:documentId/bounce',
    { config: { requiredPermission: 'banking.approve' }, preValidation, schema: { tags, params, body: bounceChequeBody, response: { 200: bounceChequeResponse } } },
    controller.bounce,
  );
};
