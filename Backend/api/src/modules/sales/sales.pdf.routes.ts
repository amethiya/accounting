import { printPreviewBody, printPreviewResponse, salesIdParams } from '@books/shared';
import { z } from 'zod';

import { makePdfHandler, packingListPdf, printPreview } from './pdf/sales.pdf.controller.js';
import { companyGuard } from './sales.documents.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { closePdfBrowser } from '../../lib/pdf.js';

/**
 * Sales PDFs, `/api/v1/sales/.../pdf` (T-1307). Every route declares its `requiredPermission` literally at the
 * call site and takes no company id from the client. The type in the path must match the document
 * (`SALES_DOCUMENT_NOT_FOUND` otherwise). The renderer's browser is closed when the server stops.
 */
const downloadFlag = z.enum(['0', '1']).default('0');
const copyQuery = z.object({ copy: z.enum(['original', 'duplicate', 'triplicate']).default('original'), download: downloadFlag });
const plainQuery = z.object({ download: downloadFlag });

export const salesPdfRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sales'];
  const preValidation = companyGuard;
  const params = salesIdParams;

  app.addHook('onClose', async () => {
    await closePdfBrowser();
  });

  app.get(
    '/sales/invoices/:id/pdf',
    { config: { requiredPermission: 'sales.print' }, preValidation, schema: { tags, params, querystring: copyQuery } },
    makePdfHandler('sales_invoice'),
  );
  app.get(
    '/sales/credit-notes/:id/pdf',
    { config: { requiredPermission: 'sales.print' }, preValidation, schema: { tags, params, querystring: plainQuery } },
    makePdfHandler('credit_note'),
  );
  app.get(
    '/sales/quotations/:id/pdf',
    { config: { requiredPermission: 'sales.print' }, preValidation, schema: { tags, params, querystring: plainQuery } },
    makePdfHandler('quotation'),
  );
  app.get(
    '/sales/proformas/:id/pdf',
    { config: { requiredPermission: 'sales.print' }, preValidation, schema: { tags, params, querystring: plainQuery } },
    makePdfHandler('proforma_invoice'),
  );
  app.get(
    '/sales/documents/:id/packing-list/pdf',
    { config: { requiredPermission: 'sales.print' }, preValidation, schema: { tags, params, querystring: plainQuery } },
    packingListPdf,
  );
  // The invoice designer lives in Settings, so whoever may see the print settings may see what they do.
  app.post(
    '/sales/print-preview',
    { config: { requiredPermission: 'settings.view' }, preValidation, schema: { tags, body: printPreviewBody, response: { 200: printPreviewResponse } } },
    printPreview,
  );
  app.get(
    '/sales/orders/:id/pdf',
    { config: { requiredPermission: 'sales.print' }, preValidation, schema: { tags, params, querystring: plainQuery } },
    makePdfHandler('sales_order'),
  );
  app.get(
    '/sales/challans/:id/pdf',
    { config: { requiredPermission: 'sales.print' }, preValidation, schema: { tags, params, querystring: copyQuery } },
    makePdfHandler('delivery_challan'),
  );
};
