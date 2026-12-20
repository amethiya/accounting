import { purchaseConversionBody, purchaseConversionCandidatesQuery, purchaseConversionCandidatesView, purchaseWriteResponse } from '@books/shared';

import { companyGuard } from './purchase.documents.controller.js';
import './purchase.guards.js';
import * as controller from './purchase.orders.controller.js';
import './purchase.orders.review.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Purchase order to bill conversions, `/api/v1/purchase/conversions` (T-1404 D6, D7). Every
 * `requiredPermission` is written out literally at the call site and no route takes a company id
 * from the client.
 */
export const purchaseConversionsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['purchase'];
  const preValidation = companyGuard;
  app.get(
    '/purchase/conversions/candidates',
    { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, querystring: purchaseConversionCandidatesQuery, response: { 200: purchaseConversionCandidatesView } } },
    controller.candidates,
  );
  app.post(
    '/purchase/conversions',
    { config: { requiredPermission: 'purchase.create' }, preValidation, schema: { tags, body: purchaseConversionBody, response: { 201: purchaseWriteResponse } } },
    controller.convert,
  );
};
