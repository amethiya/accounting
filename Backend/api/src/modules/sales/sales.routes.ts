import { salesAgentsRoutes } from './sales.agents.routes.js';
import { salesConversionsRoutes } from './sales.conversions.routes.js';
import { salesCreditNotesRoutes } from './sales.credit-notes.routes.js';
import { salesInvoicesRoutes } from './sales.invoices.routes.js';
import { salesOrdersRoutes } from './sales.orders.routes.js';
import { salesPackingRoutes } from './sales.packing.routes.js';
import { salesPdfRoutes } from './sales.pdf.routes.js';
import { salesRecurringRoutes } from './sales.recurring.routes.js';
import { salesSharePublicRoutes, salesShareRoutes } from './share/sales.share.routes.js';
import './sales.year-end-check.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Sales (M5), under `/api/v1/sales`. T-1301 registers six empty sub-plugins so the
 * later tickets edit disjoint files: invoices (T-1302), orders and conversions
 * (T-1304), credit notes (T-1305), recurring (T-1306), PDF (T-1307).
 */
export const salesRoutes: FastifyPluginAsyncZod = async (app) => {
  await app.register(salesInvoicesRoutes);
  await app.register(salesOrdersRoutes);
  await app.register(salesConversionsRoutes);
  await app.register(salesCreditNotesRoutes);
  await app.register(salesRecurringRoutes);
  await app.register(salesPdfRoutes);
  await app.register(salesPackingRoutes);
  await app.register(salesAgentsRoutes);
  await app.register(salesShareRoutes);
  await app.register(salesSharePublicRoutes);
};
