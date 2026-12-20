import type { FastifyPluginAsyncZod } from '../../common/http.js';
/** T-1903: the GSTR-1 file export, under `/api/v1/gst`. No response schema: the body is a file. */
export declare const gstGstr1ExportRoutes: FastifyPluginAsyncZod;
