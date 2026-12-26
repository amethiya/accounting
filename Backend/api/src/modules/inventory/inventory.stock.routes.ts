import {
  inventorySummaryResponse,
  itemLedgerParams,
  itemLedgerQuery,
  itemLedgerResponse,
  itemValuationMethodParams,
  itemValuationMethods,
  lowStockQuery,
  lowStockResponse,
  setItemValuationMethodBody,
  setValuationMethodBody,
  stockByGodownQuery,
  stockByGodownResponse,
  stockSummaryQuery,
  stockSummaryResponse,
  stockSpeedQuery,
  stockSpeedResponse,
  stockValuationQuery,
  stockValuationResponse,
  valuationMethodParams,
  valuationMethodsResponse,
} from '@books/shared';

import * as controller from './inventory.stock.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Stock reads and valuation methods (T-1203), under `/api/v1/inventory`. Cost and value fields
 * are `null` for callers without `accounting.view` (the controller decides, T-1201 D14). The
 * method change is `settings.edit` on the route and `inventory.view` in the controller (Q-INV-13 A).
 */
export const inventoryStockRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['inventory'];
  const preValidation = controller.companyGuard;

  app.get(
    '/inventory/stock',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, querystring: stockSummaryQuery, response: { 200: stockSummaryResponse } } },
    controller.summary,
  );
  app.get(
    '/inventory/stock/by-godown',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, querystring: stockByGodownQuery, response: { 200: stockByGodownResponse } } },
    controller.byGodown,
  );
  app.get(
    '/inventory/items/:itemId/ledger',
    {
      config: { requiredPermission: 'inventory.view' },
      preValidation,
      schema: { tags, params: itemLedgerParams, querystring: itemLedgerQuery, response: { 200: itemLedgerResponse } },
    },
    controller.ledger,
  );
  app.get(
    '/inventory/reports/valuation',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, querystring: stockValuationQuery, response: { 200: stockValuationResponse } } },
    controller.valuationReport,
  );
  app.get(
    '/inventory/reports/low-stock',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, querystring: lowStockQuery, response: { 200: lowStockResponse } } },
    controller.lowStockReport,
  );
  app.get(
    '/inventory/reports/speed',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, querystring: stockSpeedQuery, response: { 200: stockSpeedResponse } } },
    controller.speedReport,
  );
  app.get(
    '/inventory/summary',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, response: { 200: inventorySummaryResponse } } },
    controller.inventorySummary,
  );
  app.get(
    '/inventory/valuation-methods',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, response: { 200: valuationMethodsResponse } } },
    controller.valuationMethods,
  );
  app.put(
    '/inventory/valuation-methods/:financialYearId',
    {
      config: { requiredPermission: 'settings.edit' },
      preValidation,
      schema: { tags, params: valuationMethodParams, body: setValuationMethodBody, response: { 200: valuationMethodsResponse } },
    },
    controller.setValuationMethod,
  );
  app.get(
    '/inventory/items/:itemId/valuation-methods',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, params: itemLedgerParams, response: { 200: itemValuationMethods } } },
    controller.itemValuationMethods,
  );
  app.put(
    '/inventory/items/:itemId/valuation-methods/:financialYearId',
    {
      config: { requiredPermission: 'settings.edit' },
      preValidation,
      schema: { tags, params: itemValuationMethodParams, body: setItemValuationMethodBody, response: { 200: itemValuationMethods } },
    },
    controller.setItemValuationMethod,
  );
};
