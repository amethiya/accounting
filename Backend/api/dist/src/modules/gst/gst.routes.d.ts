import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * The company GST API (T-1901), all under `/api/v1/gst`. Every `requiredPermission` is written out literally at the
 * call site. The company guard is a `preValidation` hook so a company-less caller gets 403 before any body is parsed.
 */
export declare const gstRoutes: FastifyPluginAsyncZod;
