import {
  bankingDiscardResponse,
  bankingDocumentDetail,
  bankingExpectedVersionBody,
  bankingIdParams,
  bankingListResponse,
  bankingPostBody,
  bankingVoidBody,
  bankingWriteResponse,
  contraListQuery,
  createContraBody,
  updateContraBody,
} from '@books/shared';

import * as controller from './banking.contra.controller.js';
import { companyGuard } from './banking.documents.controller.js';
import './banking.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Banking sub-plugin for contra entries (T-1604), full `/banking/contras...` paths. Static `contras` wins over the
 * `/banking/:type` document routes, which only accept receipts and payments. Every `requiredPermission` is written
 * out literally at the call site; `POST/PUT` with `post: true` also check `banking.approve` in the controller. No
 * route takes a company id from the client. A contra has no allocations: that path is a 404.
 */
export const bankingContraRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['banking'];
  const preValidation = companyGuard;

  app.get(
    '/banking/contras',
    { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, querystring: contraListQuery, response: { 200: bankingListResponse } } },
    controller.list,
  );
  app.get('/banking/contras/:id', { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, params: bankingIdParams, response: { 200: bankingDocumentDetail } } }, controller.get);
  app.post(
    '/banking/contras',
    { config: { requiredPermission: 'banking.create' }, preValidation, schema: { tags, body: createContraBody, response: { 200: bankingWriteResponse, 201: bankingWriteResponse } } },
    controller.create,
  );
  app.put(
    '/banking/contras/:id',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params: bankingIdParams, body: updateContraBody, response: { 200: bankingWriteResponse } } },
    controller.update,
  );
  app.post(
    '/banking/contras/:id/post',
    { config: { requiredPermission: 'banking.approve' }, preValidation, schema: { tags, params: bankingIdParams, body: bankingPostBody, response: { 200: bankingWriteResponse } } },
    controller.post,
  );
  app.post(
    '/banking/contras/:id/discard',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params: bankingIdParams, body: bankingExpectedVersionBody, response: { 200: bankingDiscardResponse } } },
    controller.discard,
  );
  app.post(
    '/banking/contras/:id/void',
    { config: { requiredPermission: 'banking.delete' }, preValidation, schema: { tags, params: bankingIdParams, body: bankingVoidBody, response: { 200: bankingWriteResponse } } },
    controller.voidDocument,
  );
  // AC3: a contra has no allocations, so both verbs answer 404. Without these, PUT would hit the `/banking/:type/:id/allocations`
  // type enum (400) and GET would hit the deny-by-default undeclared-route guard (403).
  app.get('/banking/contras/:id/allocations', { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags } }, controller.noAllocations);
  app.put('/banking/contras/:id/allocations', { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags } }, controller.noAllocations);
};
