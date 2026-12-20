import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Sales (M5), under `/api/v1/sales`. T-1301 registers six empty sub-plugins so the
 * later tickets edit disjoint files: invoices (T-1302), orders and conversions
 * (T-1304), credit notes (T-1305), recurring (T-1306), PDF (T-1307).
 */
export declare const salesRoutes: FastifyPluginAsyncZod;
