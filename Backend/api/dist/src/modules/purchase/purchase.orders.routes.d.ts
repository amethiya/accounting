import './purchase.guards.js';
import './purchase.orders.review.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Purchase orders, `/api/v1/purchase/orders` (T-1404). Every `requiredPermission` is written out
 * literally at the call site so the `onRoute` enumeration sees a real declaration per route (a
 * route without one denies). Orders issue with `purchase.create` (Q-PUR-16 A). No route takes a
 * company id from the client: the company comes from the caller's session (`X-Company-Id`).
 */
export declare const purchaseOrdersRoutes: FastifyPluginAsyncZod;
