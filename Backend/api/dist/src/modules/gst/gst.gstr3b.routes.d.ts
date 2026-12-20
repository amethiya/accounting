import type { FastifyPluginAsyncZod } from '../../common/http.js';
/** T-1907: the GSTR-3B working, workbook and print, under `/api/v1/gst`. `requiredPermission` is literal at each call site. */
export declare const gstGstr3bRoutes: FastifyPluginAsyncZod;
