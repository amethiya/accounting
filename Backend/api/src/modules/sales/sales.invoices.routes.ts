import {
  copyInvoiceBody,
  createInvoiceBody,
  customerStanding,
  customerStandingQuery,
  invoiceListQuery,
  invoicePaymentCode,
  priceHistoryQuery,
  priceHistoryResponse,
  salesDefaultsView,
  salesDocumentDetail,
  salesExpectedVersionBody,
  salesIdParams,
  salesInvoiceListResponse,
  salesPostBody,
  salesTcsOptions,
  salesTcsOptionsQuery,
  salesVoidBody,
  salesWriteResponse,
  setInvoiceAgentBody,
  updateInvoiceBody,
} from '@books/shared';
import { z } from 'zod';

import { companyGuard, makeSalesDocumentController, salesCtxOf } from './sales.documents.controller.js';
import * as invoiceController from './sales.invoices.controller.js';
import { INVOICE_SPEC } from './sales.invoices.service.js';
import './sales.guards.js';
import { invoiceTcs } from './sales.tcs.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Sales invoices, `/api/v1/sales/invoices` and `/api/v1/sales/defaults` (T-1302). Every
 * `requiredPermission` is written out literally at the call site so the `onRoute` enumeration
 * sees a real declaration per route (a route without one denies). `POST` with `post: true` also
 * checks `sales.approve` in the controller (D5). No route takes a company id from the client:
 * the company comes from the caller's session (`X-Company-Id`, verified by the tenancy plugin).
 */
export const salesInvoicesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sales'];
  const preValidation = companyGuard;
  const shared = makeSalesDocumentController(INVOICE_SPEC);
  const discardResult = z.object({ document: salesDocumentDetail });

  app.get(
    '/sales/defaults',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, response: { 200: salesDefaultsView } } },
    invoiceController.defaults,
  );
  app.get(
    '/sales/price-history',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: priceHistoryQuery, response: { 200: priceHistoryResponse } } },
    invoiceController.priceHistory,
  );
  app.get(
    '/sales/customer-standing',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: customerStandingQuery, response: { 200: customerStanding } } },
    invoiceController.customerStanding,
  );
  app.get(
    '/sales/tcs-options',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: salesTcsOptionsQuery, response: { 200: salesTcsOptions } } },
    async (request) => ({ items: await invoiceTcs().options(await salesCtxOf(request), request.query) }),
  );
  app.get(
    '/sales/invoices',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: invoiceListQuery, response: { 200: salesInvoiceListResponse } } },
    shared.list,
  );
  app.get(
    '/sales/invoices/:id',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params: salesIdParams, response: { 200: salesDocumentDetail } } },
    shared.get,
  );
  app.get(
    '/sales/invoices/:id/payment-code',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, summary: 'The UPI code that asks for what is still due', params: salesIdParams, response: { 200: invoicePaymentCode } } },
    invoiceController.paymentCode,
  );
  app.post(
    '/sales/invoices',
    { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, body: createInvoiceBody, response: { 200: salesWriteResponse, 201: salesWriteResponse } } },
    invoiceController.create,
  );
  app.put(
    '/sales/invoices/:id',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: updateInvoiceBody, response: { 200: salesWriteResponse } } },
    shared.update,
  );
  app.post(
    '/sales/invoices/:id/post',
    { config: { requiredPermission: 'sales.approve' }, preValidation, schema: { tags, params: salesIdParams, body: salesPostBody, response: { 200: salesWriteResponse } } },
    invoiceController.post,
  );
  app.post(
    '/sales/invoices/:id/discard',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: salesExpectedVersionBody, response: { 200: discardResult } } },
    shared.discard,
  );
  app.post(
    '/sales/invoices/:id/void',
    { config: { requiredPermission: 'sales.delete' }, preValidation, schema: { tags, params: salesIdParams, body: salesVoidBody, response: { 200: salesWriteResponse } } },
    invoiceController.voidInvoice,
  );
  app.post(
    '/sales/invoices/:id/copy',
    { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, params: salesIdParams, body: copyInvoiceBody, response: { 201: discardResult } } },
    invoiceController.copy,
  );
  app.put(
    '/sales/invoices/:id/agent',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: setInvoiceAgentBody, response: { 200: discardResult } } },
    invoiceController.setAgent,
  );
};
