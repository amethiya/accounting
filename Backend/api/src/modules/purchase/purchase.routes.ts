import { purchaseAttachmentsRoutes } from './purchase.attachments.routes.js';
import { purchaseBillsRoutes } from './purchase.bills.routes.js';
import { purchaseConversionsRoutes } from './purchase.conversions.routes.js';
import { purchaseDebitNotesRoutes } from './purchase.debit-notes.routes.js';
import { purchaseOrdersRoutes } from './purchase.orders.routes.js';
import { purchasePdfRoutes } from './purchase.pdf.routes.js';
import './purchase.year-end-check.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Purchase (M6), under `/api/v1/purchase`. T-1401 registers six empty sub-plugins so the later
 * tickets edit disjoint files: bills (T-1402), orders and conversions (T-1404), debit notes
 * (T-1405), attachments (T-1406), PDF (T-1407).
 */
export const purchaseRoutes: FastifyPluginAsyncZod = async (app) => {
  await app.register(purchaseBillsRoutes);
  await app.register(purchaseOrdersRoutes);
  await app.register(purchaseConversionsRoutes);
  await app.register(purchaseDebitNotesRoutes);
  await app.register(purchaseAttachmentsRoutes);
  await app.register(purchasePdfRoutes);
};
