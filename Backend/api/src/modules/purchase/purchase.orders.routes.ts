import {
  createPurchaseOrderBody,
  purchaseDocumentDetail,
  purchaseExpectedVersionBody,
  purchaseIdParams,
  purchaseIssueBody,
  purchaseOrderCloseBody,
  purchaseOrderListQuery,
  purchaseOrderListResponse,
  purchaseVoidBody,
  purchaseWriteResponse,
  updatePurchaseOrderBody,
} from '@books/shared';
import { z } from 'zod';

import { companyGuard } from './purchase.documents.controller.js';
import './purchase.guards.js';
import * as controller from './purchase.orders.controller.js';
import './purchase.orders.review.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Purchase orders, `/api/v1/purchase/orders` (T-1404). Every `requiredPermission` is written out
 * literally at the call site so the `onRoute` enumeration sees a real declaration per route (a
 * route without one denies). Orders issue with `purchase.create` (Q-PUR-16 A). No route takes a
 * company id from the client: the company comes from the caller's session (`X-Company-Id`).
 */
export const purchaseOrdersRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['purchase'];
  const preValidation = companyGuard;
  const documentResult = z.object({ document: purchaseDocumentDetail });
  const ok = { 200: purchaseWriteResponse } as const;

  app.get('/purchase/orders', { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, querystring: purchaseOrderListQuery, response: { 200: purchaseOrderListResponse } } }, controller.list);
  app.get('/purchase/orders/:id', { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, params: purchaseIdParams, response: { 200: purchaseDocumentDetail } } }, controller.get);
  app.post('/purchase/orders', { config: { requiredPermission: 'purchase.create' }, preValidation, schema: { tags, body: createPurchaseOrderBody, response: { 200: purchaseWriteResponse, 201: purchaseWriteResponse } } }, controller.create);
  app.put('/purchase/orders/:id', { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: purchaseIdParams, body: updatePurchaseOrderBody, response: ok } }, controller.update);
  app.post('/purchase/orders/:id/issue', { config: { requiredPermission: 'purchase.create' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchaseIssueBody, response: ok } }, controller.issue);
  app.post('/purchase/orders/:id/discard', { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchaseExpectedVersionBody, response: { 200: documentResult } } }, controller.discard);
  app.post('/purchase/orders/:id/void', { config: { requiredPermission: 'purchase.delete' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchaseVoidBody, response: ok } }, controller.voidOrder);
  app.post('/purchase/orders/:id/close', { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchaseOrderCloseBody, response: { 200: documentResult } } }, controller.close);
  app.post('/purchase/orders/:id/reopen', { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchaseOrderCloseBody, response: { 200: documentResult } } }, controller.reopen);
};
