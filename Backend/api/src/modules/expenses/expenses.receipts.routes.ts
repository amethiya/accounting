import {
  expenseReceiptContentQuery,
  expenseReceiptIdParams,
  expenseReceiptListQuery,
  expenseReceiptListResponse,
  expenseReceiptResponse,
  expenseReceiptRetryBody,
  expenseReceiptUnlinkBody,
} from '@books/shared';

import { companyGuard } from './expenses.documents.controller.js';
import * as controller from './expenses.receipts.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Expense receipts (T-1505), under `/api/v1/expenses/receipts`. Every `requiredPermission` is written literally
 * at the call site (a route without one denies). The company comes from the caller's session; the second key of
 * an upload with `expenseId` and the uploader-or-approver rule of remove are checked in the controller / service.
 * The upload is multipart with a 10 MB limit enforced while streaming.
 */
export const expensesReceiptsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['expenses'];
  const preValidation = companyGuard;

  app.post(
    '/expenses/receipts',
    { config: { requiredPermission: 'expenses.create' }, preValidation, schema: { tags, consumes: ['multipart/form-data'], response: { 202: expenseReceiptResponse } } },
    controller.upload,
  );
  app.get(
    '/expenses/receipts',
    { config: { requiredPermission: 'expenses.view' }, preValidation, schema: { tags, querystring: expenseReceiptListQuery, response: { 200: expenseReceiptListResponse } } },
    controller.list,
  );
  app.get(
    '/expenses/receipts/:id',
    { config: { requiredPermission: 'expenses.view' }, preValidation, schema: { tags, params: expenseReceiptIdParams, response: { 200: expenseReceiptResponse } } },
    controller.get,
  );
  app.get(
    '/expenses/receipts/:id/content',
    { config: { requiredPermission: 'expenses.view' }, preValidation, schema: { tags, params: expenseReceiptIdParams, querystring: expenseReceiptContentQuery } },
    controller.content,
  );
  app.post(
    '/expenses/receipts/:id/retry',
    { config: { requiredPermission: 'expenses.create' }, preValidation, schema: { tags, params: expenseReceiptIdParams, body: expenseReceiptRetryBody, response: { 202: expenseReceiptResponse } } },
    controller.retry,
  );
  app.post(
    '/expenses/receipts/:id/unlink',
    { config: { requiredPermission: 'expenses.edit' }, preValidation, schema: { tags, params: expenseReceiptIdParams, body: expenseReceiptUnlinkBody, response: { 200: expenseReceiptResponse } } },
    controller.unlink,
  );
  app.delete(
    '/expenses/receipts/:id',
    { config: { requiredPermission: 'expenses.edit' }, preValidation, schema: { tags, params: expenseReceiptIdParams } },
    controller.remove,
  );
};
