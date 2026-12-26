import { purchaseIdParams } from '@books/shared';
import { z } from 'zod';

import { makePurchasePdfHandler } from './pdf/purchase.pdf.controller.js';
import { companyGuard } from './purchase.documents.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { closePdfBrowser } from '../../lib/pdf.js';

/**
 * Purchase PDFs, `/api/v1/purchase/.../pdf` (T-1407). Purchase orders, debit notes and (T-6508) bills
 * print. Every route declares its `requiredPermission` literally at the call site and takes no company
 * id from the client. The type in the path must match the document (`PURCHASE_DOCUMENT_NOT_FOUND` otherwise).
 */
const plainQuery = z.object({ download: z.enum(['0', '1']).default('0') });

export const purchasePdfRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['purchase'];
  const preValidation = companyGuard;
  const params = purchaseIdParams;

  app.addHook('onClose', async () => {
    await closePdfBrowser();
  });

  app.get(
    '/purchase/orders/:id/pdf',
    { config: { requiredPermission: 'purchase.print' }, preValidation, schema: { tags, params, querystring: plainQuery } },
    makePurchasePdfHandler('purchase_order'),
  );
  app.get(
    '/purchase/bills/:id/pdf',
    { config: { requiredPermission: 'purchase.print' }, preValidation, schema: { tags, params, querystring: plainQuery } },
    makePurchasePdfHandler('purchase_bill'),
  );
  app.get(
    '/purchase/debit-notes/:id/pdf',
    { config: { requiredPermission: 'purchase.print' }, preValidation, schema: { tags, params, querystring: plainQuery } },
    makePurchasePdfHandler('debit_note'),
  );
};
