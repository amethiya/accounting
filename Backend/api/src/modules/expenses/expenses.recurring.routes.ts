import {
  expenseRecurringDetail,
  expenseRecurringEndBody,
  expenseRecurringIdParams,
  expenseRecurringListQuery,
  expenseRecurringListResponse,
  expenseRecurringPauseBody,
  expenseRecurringBody,
  expenseRecurringResponse,
  expenseRecurringResumeBody,
  expenseRecurringRunNowBody,
  expenseRecurringRunNowResponse,
  updateExpenseRecurringBody,
} from '@books/shared';

import { companyGuard } from './expenses.documents.controller.js';
import * as controller from './expenses.recurring.controller.js';
import './expenses.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Recurring expenses (T-1506), under `/api/v1/expenses/recurring`. Every route declares its
 * `requiredPermission` literally at the call site and takes no company id from the client (the company is
 * the session's, verified by the tenancy plugin). The static `/expenses/recurring` segment is registered
 * beside `/expenses/:id` (T-1503); find-my-way prefers the static segment, so it is not captured.
 */
export const expensesRecurringRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['expenses'];
  const preValidation = companyGuard;

  app.get(
    '/expenses/recurring',
    { config: { requiredPermission: 'expenses.view' }, preValidation, schema: { tags, querystring: expenseRecurringListQuery, response: { 200: expenseRecurringListResponse } } },
    controller.list,
  );
  app.get(
    '/expenses/recurring/:id',
    { config: { requiredPermission: 'expenses.view' }, preValidation, schema: { tags, params: expenseRecurringIdParams, response: { 200: expenseRecurringDetail } } },
    controller.get,
  );
  app.post(
    '/expenses/recurring',
    { config: { requiredPermission: 'expenses.create' }, preValidation, schema: { tags, body: expenseRecurringBody, response: { 201: expenseRecurringResponse } } },
    controller.create,
  );
  app.put(
    '/expenses/recurring/:id',
    { config: { requiredPermission: 'expenses.edit' }, preValidation, schema: { tags, params: expenseRecurringIdParams, body: updateExpenseRecurringBody, response: { 200: expenseRecurringResponse } } },
    controller.update,
  );
  app.post(
    '/expenses/recurring/:id/pause',
    { config: { requiredPermission: 'expenses.edit' }, preValidation, schema: { tags, params: expenseRecurringIdParams, body: expenseRecurringPauseBody, response: { 200: expenseRecurringResponse } } },
    controller.pause,
  );
  app.post(
    '/expenses/recurring/:id/resume',
    { config: { requiredPermission: 'expenses.edit' }, preValidation, schema: { tags, params: expenseRecurringIdParams, body: expenseRecurringResumeBody, response: { 200: expenseRecurringResponse } } },
    controller.resume,
  );
  app.post(
    '/expenses/recurring/:id/end',
    { config: { requiredPermission: 'expenses.edit' }, preValidation, schema: { tags, params: expenseRecurringIdParams, body: expenseRecurringEndBody, response: { 200: expenseRecurringResponse } } },
    controller.end,
  );
  app.post(
    '/expenses/recurring/:id/run-now',
    { config: { requiredPermission: 'expenses.create' }, preValidation, schema: { tags, params: expenseRecurringIdParams, body: expenseRecurringRunNowBody, response: { 200: expenseRecurringRunNowResponse } } },
    controller.runNow,
  );
};
