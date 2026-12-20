import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * GSTR-2B uploads (T-1905), under `/api/v1/gst/gstr2b/uploads`. Every `requiredPermission` is written literally at
 * the call site. The company comes from the session, never the client. The upload is multipart (25 MB JSON / 10 MB
 * xlsx, enforced while streaming).
 */
export declare const gstGstr2bUploadsRoutes: FastifyPluginAsyncZod;
