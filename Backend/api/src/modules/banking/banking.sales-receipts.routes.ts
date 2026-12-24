import {
  bankingDiscardResponse,
  bankingDocumentDetail,
  bankingExpectedVersionBody,
  bankingIdParams,
  bankingListResponse,
  bankingWriteResponse,
  createSalesReceiptBody,
  salesOpenInvoicesQuery,
  salesOpenInvoicesResponse,
  salesReceiptDefaultsView,
  salesReceiptListQuery,
  updateSalesReceiptBody,
} from '@books/shared';

import * as controller from './banking.sales-receipts.controller.js';
import { companyGuard } from './banking.settlements.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Sales User receipts against invoices (T-1603 D11, Q-ROLE-10 A / Q-BNK-13 A), full `/banking/invoice-receipts...`
 * paths, gated by the SALES keys (no banking key is granted to the Sales User). Every `requiredPermission` is
 * written out literally. There is no post, void or allocations route here: a receipt is submitted for review and
 * posted by a `banking.approve` holder. Reads, edits and discards see only the caller's own `sales` receipts
 * (the service answers 404 for anything else). Static paths win over `/banking/:type`.
 */
export const bankingSalesReceiptsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['banking'];
  const preValidation = companyGuard;
  const idParams = bankingIdParams;

  app.get(
    '/banking/invoice-receipts/defaults',
    { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, response: { 200: salesReceiptDefaultsView } } },
    controller.defaults,
  );
  app.get(
    '/banking/invoice-receipts/open-invoices',
    { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, querystring: salesOpenInvoicesQuery, response: { 200: salesOpenInvoicesResponse } } },
    controller.openInvoices,
  );
  app.get(
    '/banking/invoice-receipts',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: salesReceiptListQuery, response: { 200: bankingListResponse } } },
    controller.list,
  );
  app.get(
    '/banking/invoice-receipts/:id',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params: idParams, response: { 200: bankingDocumentDetail } } },
    controller.get,
  );
  app.post(
    '/banking/invoice-receipts',
    { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, body: createSalesReceiptBody, response: { 200: bankingWriteResponse, 201: bankingWriteResponse } } },
    controller.create,
  );
  app.put(
    '/banking/invoice-receipts/:id',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: idParams, body: updateSalesReceiptBody, response: { 200: bankingWriteResponse } } },
    controller.update,
  );
  app.post(
    '/banking/invoice-receipts/:id/discard',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: idParams, body: bankingExpectedVersionBody, response: { 200: bankingDiscardResponse } } },
    controller.discard,
  );
};
