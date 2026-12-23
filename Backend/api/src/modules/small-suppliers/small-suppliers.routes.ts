import {
  recordIdParams,
  smallBillAcceptedBody,
  smallBillListQuery,
  smallBillListResponse,
  smallBillParams,
  smallBillView,
  smallSupplierBody,
  smallSupplierListQuery,
  smallSupplierListResponse,
  smallSupplierSummary,
  smallSupplierView,
} from '@books/shared';

import * as controller from './small-suppliers.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { companyGuard as preValidation } from '../../common/module-kit.js';

/** Paying small suppliers in time, under `/api/v1/small-suppliers`. Runs on the purchase permissions; no company switch. */
export const smallSuppliersRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['small-suppliers'];

  app.get('/small-suppliers/summary', { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, response: { 200: smallSupplierSummary } } }, controller.summary);
  app.get('/small-suppliers/bills', { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, querystring: smallBillListQuery, response: { 200: smallBillListResponse } } }, controller.bills);
  app.put(
    '/small-suppliers/bills/:type/:id/accepted',
    { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: smallBillParams, body: smallBillAcceptedBody, response: { 200: smallBillView } } },
    controller.saveAccepted,
  );
  app.get('/small-suppliers/suppliers', { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, querystring: smallSupplierListQuery, response: { 200: smallSupplierListResponse } } }, controller.suppliers);
  app.put(
    '/small-suppliers/suppliers/:id',
    { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: recordIdParams, body: smallSupplierBody, response: { 200: smallSupplierView } } },
    controller.saveSupplier,
  );
};
