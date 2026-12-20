import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Reports (M9), under `/api/v1/reports`. Every `requiredPermission` is written out literally. Data routes added
 * by later tickets declare the report's first view key and call `canAccess` for the rest (D7). No route takes a
 * company id from the client.
 */
export declare const reportsRoutes: FastifyPluginAsyncZod;
