import { openItemsQuery, openItemsResponse, settlementsQuery, settlementsResponse } from '@books/shared';

import './banking.guards.js';
import * as controller from './banking.settlements.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Open items and settlement reads (T-1602), full `/banking/...` paths. Every `requiredPermission` is written
 * literally at the call site (a route without one denies). The three settlement reads hold the TARGET module's
 * view key, so a Sales User sees what was received against invoices without any banking key. Importing
 * `banking.guards.js` registers the void guards (D6) at module load.
 */
export const bankingSettlementsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['banking'];
  const preValidation = controller.companyGuard;

  app.get(
    '/banking/open-items',
    { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, querystring: openItemsQuery, response: { 200: openItemsResponse } } },
    controller.openItems,
  );
  app.get(
    '/banking/settlements/sales-invoices',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: settlementsQuery, response: { 200: settlementsResponse } } },
    controller.settlementsFor('sales_invoice'),
  );
  app.get(
    '/banking/settlements/purchase-bills',
    { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, querystring: settlementsQuery, response: { 200: settlementsResponse } } },
    controller.settlementsFor('purchase_bill'),
  );
  app.get(
    '/banking/settlements/expenses',
    { config: { requiredPermission: 'expenses.view' }, preValidation, schema: { tags, querystring: settlementsQuery, response: { 200: settlementsResponse } } },
    controller.settlementsFor('expense'),
  );
};
