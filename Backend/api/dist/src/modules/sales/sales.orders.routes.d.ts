import './sales.guards.js';
import './sales.orders.review.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Quotations, orders and challans, `/api/v1/sales/{quotations,orders,challans}` (T-1304). Every
 * `requiredPermission` is written out literally at the call site so the `onRoute` enumeration sees
 * a real declaration per route (a route without one denies). Issuing a challan needs `sales.approve`
 * (it moves stock, Q-SAL-13 A); quotations and orders issue with `sales.create` (Q-SAL-14 A). No
 * route takes a company id from the client: the company comes from the caller's session.
 */
export declare const salesOrdersRoutes: FastifyPluginAsyncZod;
