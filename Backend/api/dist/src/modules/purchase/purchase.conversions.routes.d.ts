import './purchase.guards.js';
import './purchase.orders.review.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Purchase order to bill conversions, `/api/v1/purchase/conversions` (T-1404 D6, D7). Every
 * `requiredPermission` is written out literally at the call site and no route takes a company id
 * from the client.
 */
export declare const purchaseConversionsRoutes: FastifyPluginAsyncZod;
