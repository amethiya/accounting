import {
  paginated,
  recordIdParams,
  tradingAccountBody,
  tradingAccountList,
  tradingAccountUpdateBody,
  tradingAccountView,
  tradingAssignBody,
  tradingAssignResult,
  tradingItemQuery,
  tradingItemView,
  tradingLedgerList,
  tradingReport,
  tradingReportQuery,
} from '@books/shared';

import * as controller from './trading-accounts.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Trading accounts, under `/api/v1/trading-accounts`. Every route needs the company switch and names its permission literally. */
export const tradingAccountsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['trading-accounts'];
  const preValidation = controller.guard;

  app.get('/trading-accounts', { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, response: { 200: tradingAccountList } } }, controller.list);
  app.post('/trading-accounts', { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, body: tradingAccountBody, response: { 201: tradingAccountView } } }, controller.create);
  app.put('/trading-accounts/:id', { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, params: recordIdParams, body: tradingAccountUpdateBody, response: { 200: tradingAccountView } } }, controller.update);
  app.get('/trading-accounts/items', { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, querystring: tradingItemQuery, response: { 200: paginated(tradingItemView) } } }, controller.listItems);
  app.put('/trading-accounts/items', { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, body: tradingAssignBody, response: { 200: tradingAssignResult } } }, controller.assignItems);
  app.get('/trading-accounts/ledgers', { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, response: { 200: tradingLedgerList } } }, controller.listLedgers);
  app.put('/trading-accounts/ledgers', { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, body: tradingAssignBody, response: { 200: tradingAssignResult } } }, controller.assignLedgers);
  // Gross profit: the service also asks for PROFIT_FIGURE_KEYS, which a data-entry role lacks.
  app.get('/trading-accounts/report', { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: tradingReportQuery, response: { 200: tradingReport } } }, controller.report);
};
