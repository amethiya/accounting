import {
  createChallanBody,
  createProformaBody,
  createQuotationBody,
  createSalesOrderBody,
  orderCloseBody,
  quotationOutcomeBody,
  salesDocumentDetail,
  salesExpectedVersionBody,
  salesIdParams,
  salesInvoiceListResponse,
  salesOrderLikeListQuery,
  salesVoidBody,
  salesWriteResponse,
  issueDocumentBody,
  updateChallanBody,
  updateProformaBody,
  updateQuotationBody,
  updateSalesOrderBody,
} from '@books/shared';
import { z } from 'zod';

import { companyGuard } from './sales.documents.controller.js';
import * as controller from './sales.orders.controller.js';
import './sales.guards.js';
import './sales.orders.review.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Quotations, proforma invoices, orders and challans, `/api/v1/sales/{quotations,proformas,orders,challans}` (T-1304). Every
 * `requiredPermission` is written out literally at the call site so the `onRoute` enumeration sees
 * a real declaration per route (a route without one denies). Issuing a challan needs `sales.approve`
 * (it moves stock, Q-SAL-13 A); quotations and orders issue with `sales.create` (Q-SAL-14 A). No
 * route takes a company id from the client: the company comes from the caller's session.
 */
export const salesOrdersRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sales'];
  const preValidation = companyGuard;
  const documentResult = z.object({ document: salesDocumentDetail });
  const ok = { 200: salesWriteResponse } as const;
  const created = { 200: salesWriteResponse, 201: salesWriteResponse } as const;

  // ------------------------------------------------------------------ quotations
  const q = controller.quotationController;
  app.get('/sales/quotations', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: salesOrderLikeListQuery, response: { 200: salesInvoiceListResponse } } }, q.list);
  app.get('/sales/quotations/:id', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params: salesIdParams, response: { 200: salesDocumentDetail } } }, q.get);
  app.post('/sales/quotations', { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, body: createQuotationBody, response: created } }, q.create);
  app.put('/sales/quotations/:id', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: updateQuotationBody, response: ok } }, q.update);
  app.post('/sales/quotations/:id/issue', { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, params: salesIdParams, body: issueDocumentBody, response: ok } }, q.issue);
  app.post('/sales/quotations/:id/discard', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: salesExpectedVersionBody, response: { 200: documentResult } } }, q.discard);
  app.post('/sales/quotations/:id/void', { config: { requiredPermission: 'sales.delete' }, preValidation, schema: { tags, params: salesIdParams, body: salesVoidBody, response: ok } }, q.voidDocument);
  app.post('/sales/quotations/:id/outcome', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: quotationOutcomeBody, response: { 200: documentResult } } }, controller.setOutcome);

  // ------------------------------------------------------------------ proforma invoices
  const p = controller.proformaController;
  app.get('/sales/proformas', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: salesOrderLikeListQuery, response: { 200: salesInvoiceListResponse } } }, p.list);
  app.get('/sales/proformas/:id', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params: salesIdParams, response: { 200: salesDocumentDetail } } }, p.get);
  app.post('/sales/proformas', { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, body: createProformaBody, response: created } }, p.create);
  app.put('/sales/proformas/:id', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: updateProformaBody, response: ok } }, p.update);
  app.post('/sales/proformas/:id/issue', { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, params: salesIdParams, body: issueDocumentBody, response: ok } }, p.issue);
  app.post('/sales/proformas/:id/discard', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: salesExpectedVersionBody, response: { 200: documentResult } } }, p.discard);
  app.post('/sales/proformas/:id/void', { config: { requiredPermission: 'sales.delete' }, preValidation, schema: { tags, params: salesIdParams, body: salesVoidBody, response: ok } }, p.voidDocument);

  // ----------------------------------------------------------------- sales orders
  const o = controller.orderController;
  app.get('/sales/orders', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: salesOrderLikeListQuery, response: { 200: salesInvoiceListResponse } } }, o.list);
  app.get('/sales/orders/:id', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params: salesIdParams, response: { 200: salesDocumentDetail } } }, o.get);
  app.post('/sales/orders', { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, body: createSalesOrderBody, response: created } }, o.create);
  app.put('/sales/orders/:id', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: updateSalesOrderBody, response: ok } }, o.update);
  app.post('/sales/orders/:id/issue', { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, params: salesIdParams, body: issueDocumentBody, response: ok } }, o.issue);
  app.post('/sales/orders/:id/discard', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: salesExpectedVersionBody, response: { 200: documentResult } } }, o.discard);
  app.post('/sales/orders/:id/void', { config: { requiredPermission: 'sales.delete' }, preValidation, schema: { tags, params: salesIdParams, body: salesVoidBody, response: ok } }, o.voidDocument);
  app.post('/sales/orders/:id/close', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: orderCloseBody, response: { 200: documentResult } } }, controller.closeOrder);
  app.post('/sales/orders/:id/reopen', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: orderCloseBody, response: { 200: documentResult } } }, controller.reopenOrder);

  // -------------------------------------------------------------- delivery challans
  const c = controller.challanController;
  app.get('/sales/challans', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: salesOrderLikeListQuery, response: { 200: salesInvoiceListResponse } } }, c.list);
  app.get('/sales/challans/:id', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params: salesIdParams, response: { 200: salesDocumentDetail } } }, c.get);
  app.post('/sales/challans', { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, body: createChallanBody, response: created } }, c.create);
  app.put('/sales/challans/:id', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: updateChallanBody, response: ok } }, c.update);
  app.post('/sales/challans/:id/issue', { config: { requiredPermission: 'sales.approve' }, preValidation, schema: { tags, params: salesIdParams, body: issueDocumentBody, response: ok } }, c.issue);
  app.post('/sales/challans/:id/discard', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: salesExpectedVersionBody, response: { 200: documentResult } } }, c.discard);
  app.post('/sales/challans/:id/void', { config: { requiredPermission: 'sales.delete' }, preValidation, schema: { tags, params: salesIdParams, body: salesVoidBody, response: ok } }, c.voidDocument);
};
