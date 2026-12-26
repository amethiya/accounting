import {
  billListQuery,
  createBillBody,
  priceHistoryQuery,
  priceHistoryResponse,
  purchaseBillListResponse,
  purchaseDefaultsView,
  purchaseDocumentDetail,
  purchaseExpectedVersionBody,
  purchaseIdParams,
  purchasePostBody,
  purchaseVoidBody,
  purchaseWriteResponse,
  updateBillBody,
} from '@books/shared';
import { z } from 'zod';

import * as billController from './purchase.bills.controller.js';
import { BILL_SPEC } from './purchase.bills.service.js';
import { companyGuard, makePurchaseDocumentController } from './purchase.documents.controller.js';
import './purchase.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Purchase bills, `/api/v1/purchase/bills` and `/api/v1/purchase/defaults` (T-1402). Every
 * `requiredPermission` is written out literally at the call site so the `onRoute` enumeration
 * sees a real declaration per route (a route without one denies). `POST` with `post: true` also
 * checks `purchase.approve` in the controller (D5). No route takes a company id from the client:
 * the company comes from the caller's session (`X-Company-Id`, verified by the tenancy plugin).
 */
export const purchaseBillsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['purchase'];
  const preValidation = companyGuard;
  const shared = makePurchaseDocumentController(BILL_SPEC);
  const discardResult = z.object({ document: purchaseDocumentDetail });

  app.get(
    '/purchase/defaults',
    { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, response: { 200: purchaseDefaultsView } } },
    billController.defaults,
  );
  app.get(
    '/purchase/price-history',
    { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, querystring: priceHistoryQuery, response: { 200: priceHistoryResponse } } },
    billController.priceHistory,
  );
  app.get(
    '/purchase/bills',
    { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, querystring: billListQuery, response: { 200: purchaseBillListResponse } } },
    shared.list,
  );
  app.get(
    '/purchase/bills/:id',
    { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, params: purchaseIdParams, response: { 200: purchaseDocumentDetail } } },
    shared.get,
  );
  app.post(
    '/purchase/bills',
    { config: { requiredPermission: 'purchase.create' }, preValidation, schema: { tags, body: createBillBody, response: { 200: purchaseWriteResponse, 201: purchaseWriteResponse } } },
    billController.create,
  );
  app.put(
    '/purchase/bills/:id',
    { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: purchaseIdParams, body: updateBillBody, response: { 200: purchaseWriteResponse } } },
    shared.update,
  );
  app.post(
    '/purchase/bills/:id/post',
    { config: { requiredPermission: 'purchase.approve' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchasePostBody, response: { 200: purchaseWriteResponse } } },
    billController.post,
  );
  app.post(
    '/purchase/bills/:id/discard',
    { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchaseExpectedVersionBody, response: { 200: discardResult } } },
    shared.discard,
  );
  app.post(
    '/purchase/bills/:id/void',
    { config: { requiredPermission: 'purchase.delete' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchaseVoidBody, response: { 200: purchaseWriteResponse } } },
    billController.voidBill,
  );
};
