import type { FastifyPluginAsyncZod } from '../../common/http.js';
/** T-1908: return period status, snapshot and drift, under `/api/v1/gst`. `requiredPermission` is literal at each call site. */
export declare const gstPeriodsRoutes: FastifyPluginAsyncZod;
