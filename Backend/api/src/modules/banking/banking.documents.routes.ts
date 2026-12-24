import {
  bankingDefaultsView,
  bankingDiscardResponse,
  bankingDocumentDetail,
  bankingExpectedVersionBody,
  bankingIdParams,
  bankingListQuery,
  bankingListResponse,
  bankingPostBody,
  bankingTypeParams,
  bankingVoidBody,
  bankingWriteResponse,
  createReceiptPaymentBody,
  reallocateBody,
  updateReceiptPaymentBody,
} from '@books/shared';

import * as controller from './banking.documents.controller.js';
import './banking.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Receipts and payments (T-1603), full `/banking/...` paths. Every `requiredPermission` is written out literally at
 * the call site so the `onRoute` enumeration sees a real declaration per route (a route without one denies).
 * `POST/PUT` with `post: true` also check `banking.approve` in the controller (D4). No route takes a company id from
 * the client: the company comes from the caller's session (`X-Company-Id`). `/banking/defaults` is static and wins
 * over `/banking/:type`; the Sales User routes under `/banking/invoice-receipts` are in banking.sales-receipts.routes.ts.
 */
export const bankingDocumentsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['banking'];
  const preValidation = controller.companyGuard;
  const typeParams = bankingTypeParams;
  const idParams = bankingTypeParams.merge(bankingIdParams);

  app.get('/banking/defaults', { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, response: { 200: bankingDefaultsView } } }, controller.defaults);
  app.get(
    '/banking/:type',
    { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, params: typeParams, querystring: bankingListQuery, response: { 200: bankingListResponse } } },
    controller.list,
  );
  app.get('/banking/:type/:id', { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, params: idParams, response: { 200: bankingDocumentDetail } } }, controller.get);
  app.post(
    '/banking/:type',
    { config: { requiredPermission: 'banking.create' }, preValidation, schema: { tags, params: typeParams, body: createReceiptPaymentBody, response: { 200: bankingWriteResponse, 201: bankingWriteResponse } } },
    controller.create,
  );
  app.put(
    '/banking/:type/:id',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params: idParams, body: updateReceiptPaymentBody, response: { 200: bankingWriteResponse } } },
    controller.update,
  );
  app.post(
    '/banking/:type/:id/post',
    { config: { requiredPermission: 'banking.approve' }, preValidation, schema: { tags, params: idParams, body: bankingPostBody, response: { 200: bankingWriteResponse } } },
    controller.post,
  );
  app.post(
    '/banking/:type/:id/discard',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params: idParams, body: bankingExpectedVersionBody, response: { 200: bankingDiscardResponse } } },
    controller.discard,
  );
  app.post(
    '/banking/:type/:id/void',
    { config: { requiredPermission: 'banking.delete' }, preValidation, schema: { tags, params: idParams, body: bankingVoidBody, response: { 200: bankingWriteResponse } } },
    controller.voidDocument,
  );
  app.put(
    '/banking/:type/:id/allocations',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params: idParams, body: reallocateBody, response: { 200: bankingWriteResponse } } },
    controller.reallocate,
  );
};
