import {
  budgetBody,
  budgetDetailView,
  budgetIdParams,
  budgetListResponse,
  budgetReportQuery,
  budgetReportView,
  costCentreReportQuery,
  costCentreReportView,
  listBudgetsQuery,
  updateBudgetBody,
} from '@books/shared';

import * as controller from './budgets.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** M21 — budgets, budget against actual, and figures per cost centre. The cost centres themselves are a master (`/masters/cost-centres`). */
export const budgetsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['budgets'];
  const preValidation = controller.companyGuard;

  app.get(
    '/budgets',
    { config: { requiredPermission: 'budgets.view' }, preValidation, schema: { tags, querystring: listBudgetsQuery, response: { 200: budgetListResponse } } },
    controller.list,
  );
  app.get(
    '/budgets/cost-centre-summary',
    { config: { requiredPermission: 'budgets.view' }, preValidation, schema: { tags, querystring: costCentreReportQuery, response: { 200: costCentreReportView } } },
    controller.costCentreReport,
  );
  app.post(
    '/budgets',
    { config: { requiredPermission: 'budgets.create' }, preValidation, schema: { tags, body: budgetBody, response: { 201: budgetDetailView } } },
    controller.create,
  );
  app.get(
    '/budgets/:id',
    { config: { requiredPermission: 'budgets.view' }, preValidation, schema: { tags, params: budgetIdParams, response: { 200: budgetDetailView } } },
    controller.get,
  );
  app.get(
    '/budgets/:id/report',
    {
      config: { requiredPermission: 'budgets.view' },
      preValidation,
      schema: { tags, params: budgetIdParams, querystring: budgetReportQuery, response: { 200: budgetReportView } },
    },
    controller.report,
  );
  app.put(
    '/budgets/:id',
    { config: { requiredPermission: 'budgets.edit' }, preValidation, schema: { tags, params: budgetIdParams, body: updateBudgetBody, response: { 200: budgetDetailView } } },
    controller.update,
  );
  app.delete(
    '/budgets/:id',
    { config: { requiredPermission: 'budgets.delete' }, preValidation, schema: { tags, params: budgetIdParams } },
    controller.remove,
  );
};
