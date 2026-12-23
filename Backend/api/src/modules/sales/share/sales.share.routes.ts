import {
  createInvoiceShareBody,
  emailInvoiceShareBody,
  invoiceShareLink,
  invoiceShareQueued,
  invoiceShareView,
  revokeInvoiceSharesResponse,
  salesIdParams,
  sharedInvoice,
  sharedInvoiceBody,
} from '@books/shared';

import * as controller from './sales.share.controller.js';
import type { FastifyPluginAsyncZod } from '../../../common/http.js';
import { companyGuard } from '../sales.documents.controller.js';

/** Sharing an invoice (M23), `/api/v1/sales/invoices/:id/share`. The service also requires `sales.view`. */
export const salesShareRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sales'];
  const preValidation = companyGuard;
  const params = salesIdParams;

  app.get(
    '/sales/invoices/:id/share',
    { config: { requiredPermission: 'sales.share' }, preValidation, schema: { tags, params, response: { 200: invoiceShareView } } },
    controller.view,
  );
  app.post(
    '/sales/invoices/:id/share',
    { config: { requiredPermission: 'sales.share' }, preValidation, schema: { tags, params, body: createInvoiceShareBody, response: { 201: invoiceShareLink } } },
    controller.create,
  );
  app.post(
    '/sales/invoices/:id/share/email',
    { config: { requiredPermission: 'sales.share' }, preValidation, schema: { tags, params, body: emailInvoiceShareBody, response: { 202: invoiceShareQueued } } },
    controller.email,
  );
  app.post(
    '/sales/invoices/:id/share/revoke',
    { config: { requiredPermission: 'sales.share' }, preValidation, schema: { tags, params, response: { 200: revokeInvoiceSharesResponse } } },
    controller.revoke,
  );
};

/** The customer's side: public, rate-limited per IP here and per link in the service. The token travels in the body only. */
export const salesSharePublicRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sales'];
  app.post(
    '/public/shared-invoice/lookup',
    {
      config: { public: true, rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { tags, summary: 'The invoice behind a shared link (public)', body: sharedInvoiceBody, response: { 200: sharedInvoice } },
    },
    controller.lookup,
  );
  app.post(
    '/public/shared-invoice/pdf',
    {
      config: { public: true, rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { tags, summary: 'The PDF of the invoice behind a shared link (public)', body: sharedInvoiceBody },
    },
    controller.pdf,
  );
};
