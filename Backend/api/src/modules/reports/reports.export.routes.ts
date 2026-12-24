import { reportExportRequest, reportKeyParams, reportPrintBody, reportTableView } from '@books/shared';

import { companyGuard } from './reports.controller.js';
import * as controller from './reports.export.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Report export and print (T-1702 D9), under `/api/v1/reports`. Two route families because route keys are
 * literal: `/reports/:key/...` declares `reports.*` and refuses stock keys, `/reports/stock/:key/...` declares
 * `inventory.*` and accepts stock keys only. The controller enforces the rest of the access row (T-1701 D3).
 */
export const reportsExportRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['reports'];
  const preValidation = companyGuard;

  app.post(
    '/reports/:key/export',
    { config: { requiredPermission: 'reports.export' }, preValidation, schema: { tags, params: reportKeyParams, body: reportExportRequest } },
    controller.makeExportHandler('reports'),
  );
  app.post(
    '/reports/:key/print',
    { config: { requiredPermission: 'reports.print' }, preValidation, schema: { tags, params: reportKeyParams, body: reportPrintBody } },
    controller.makePrintHandler('reports'),
  );
  app.post(
    '/reports/stock/:key/export',
    { config: { requiredPermission: 'inventory.export' }, preValidation, schema: { tags, params: reportKeyParams, body: reportExportRequest } },
    controller.makeExportHandler('stock'),
  );
  app.post(
    '/reports/stock/:key/print',
    { config: { requiredPermission: 'inventory.print' }, preValidation, schema: { tags, params: reportKeyParams, body: reportPrintBody } },
    controller.makePrintHandler('stock'),
  );
  // T-5903: the report as worded rows, for the phone app. POST because a report's parameters travel in the body, as above.
  app.post(
    '/reports/:key/table',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, params: reportKeyParams, body: reportPrintBody, response: { 200: reportTableView } } },
    controller.makeTableHandler('reports'),
  );
  app.post(
    '/reports/stock/:key/table',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, params: reportKeyParams, body: reportPrintBody, response: { 200: reportTableView } } },
    controller.makeTableHandler('stock'),
  );
};
