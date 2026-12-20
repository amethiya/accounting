import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Purchase (M6), under `/api/v1/purchase`. T-1401 registers six empty sub-plugins so the later
 * tickets edit disjoint files: bills (T-1402), orders and conversions (T-1404), debit notes
 * (T-1405), attachments (T-1406), PDF (T-1407).
 */
export declare const purchaseRoutes: FastifyPluginAsyncZod;
