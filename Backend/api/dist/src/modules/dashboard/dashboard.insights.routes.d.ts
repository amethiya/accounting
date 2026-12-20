import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Business dashboard insights (T-2702), under `/api/v1/dashboard/business`. `top` and `alerts` use route key
 * `company.view` with per-section keys applied in the service; `gst` needs `gst.view`. No route takes a company id.
 */
export declare const dashboardInsightsRoutes: FastifyPluginAsyncZod;
