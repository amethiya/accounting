import {
  createExpenseBody,
  expenseDefaultsView,
  expenseDetail,
  expenseExpectedVersionBody,
  expenseIdParams,
  expenseListQuery,
  expenseListResponse,
  expensePostBody,
  expenseVoidBody,
  expenseWriteResponse,
  updateExpenseBody,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './expenses.documents.controller.js';
import './expenses.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Expense documents (T-1503), under `/api/v1/expenses`. Every `requiredPermission` is written out literally at
 * the call site so the `onRoute` enumeration sees a real declaration per route (a route without one denies).
 * `POST /expenses` with `post: true` also checks `expenses.approve` in the controller (D5). No route takes a
 * company id from the client: the company comes from the caller's session (`X-Company-Id`).
 */
export const expensesDocumentsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['expenses'];
  const preValidation = controller.companyGuard;
  const discardResult = z.object({ expense: expenseDetail });

  app.get('/expenses/defaults', { config: { requiredPermission: 'expenses.view' }, preValidation, schema: { tags, response: { 200: expenseDefaultsView } } }, controller.defaults);
  app.get('/expenses', { config: { requiredPermission: 'expenses.view' }, preValidation, schema: { tags, querystring: expenseListQuery, response: { 200: expenseListResponse } } }, controller.list);
  app.get('/expenses/:id', { config: { requiredPermission: 'expenses.view' }, preValidation, schema: { tags, params: expenseIdParams, response: { 200: expenseDetail } } }, controller.get);
  app.post(
    '/expenses',
    { config: { requiredPermission: 'expenses.create' }, preValidation, schema: { tags, body: createExpenseBody, response: { 200: expenseWriteResponse, 201: expenseWriteResponse } } },
    controller.create,
  );
  app.put(
    '/expenses/:id',
    { config: { requiredPermission: 'expenses.edit' }, preValidation, schema: { tags, params: expenseIdParams, body: updateExpenseBody, response: { 200: expenseWriteResponse } } },
    controller.update,
  );
  app.post(
    '/expenses/:id/post',
    { config: { requiredPermission: 'expenses.approve' }, preValidation, schema: { tags, params: expenseIdParams, body: expensePostBody, response: { 200: expenseWriteResponse } } },
    controller.post,
  );
  app.post(
    '/expenses/:id/discard',
    { config: { requiredPermission: 'expenses.edit' }, preValidation, schema: { tags, params: expenseIdParams, body: expenseExpectedVersionBody, response: { 200: discardResult } } },
    controller.discard,
  );
  app.post(
    '/expenses/:id/void',
    { config: { requiredPermission: 'expenses.delete' }, preValidation, schema: { tags, params: expenseIdParams, body: expenseVoidBody, response: { 200: expenseWriteResponse } } },
    controller.voidExpense,
  );
};
