import './sales.guards.js';
import './sales.orders.review.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Document conversions, `/api/v1/sales/conversions` (T-1304 D8, D9). Every `requiredPermission` is
 * written out literally at the call site and no route takes a company id from the client.
 */
export declare const salesConversionsRoutes: FastifyPluginAsyncZod;
