import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Number series settings (T-0902), under `/api/v1/settings/number-series`. Every
 * `requiredPermission` is written out literally; the company guard is a
 * `preValidation` hook so a company-less caller gets 403 before a body is parsed.
 */
export declare const numberingRoutes: FastifyPluginAsyncZod;
