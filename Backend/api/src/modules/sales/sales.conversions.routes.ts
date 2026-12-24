import { conversionBody, conversionCandidatesQuery, conversionCandidatesView, salesWriteResponse } from '@books/shared';

import { companyGuard } from './sales.documents.controller.js';
import * as controller from './sales.orders.controller.js';
import './sales.guards.js';
import './sales.orders.review.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Document conversions, `/api/v1/sales/conversions` (T-1304 D8, D9). Every `requiredPermission` is
 * written out literally at the call site and no route takes a company id from the client.
 */
export const salesConversionsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sales'];
  const preValidation = companyGuard;
  app.get(
    '/sales/conversions/candidates',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: conversionCandidatesQuery, response: { 200: conversionCandidatesView } } },
    controller.candidates,
  );
  app.post(
    '/sales/conversions',
    { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, body: conversionBody, response: { 201: salesWriteResponse } } },
    controller.convert,
  );
};
