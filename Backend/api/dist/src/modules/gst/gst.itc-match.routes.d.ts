import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * GSTR-2B to books ITC match (T-1906), under `/api/v1/gst/itc-match`. Every `requiredPermission` is written literally
 * at the call site. The company comes from the session, never the client. `rowKey` is URL-encoded (it contains `|`).
 */
export declare const gstItcMatchRoutes: FastifyPluginAsyncZod;
