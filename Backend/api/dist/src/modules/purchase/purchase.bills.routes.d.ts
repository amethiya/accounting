import './purchase.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Purchase bills, `/api/v1/purchase/bills` and `/api/v1/purchase/defaults` (T-1402). Every
 * `requiredPermission` is written out literally at the call site so the `onRoute` enumeration
 * sees a real declaration per route (a route without one denies). `POST` with `post: true` also
 * checks `purchase.approve` in the controller (D5). No route takes a company id from the client:
 * the company comes from the caller's session (`X-Company-Id`, verified by the tenancy plugin).
 */
export declare const purchaseBillsRoutes: FastifyPluginAsyncZod;
