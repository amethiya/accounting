import './sales.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Sales invoices, `/api/v1/sales/invoices` and `/api/v1/sales/defaults` (T-1302). Every
 * `requiredPermission` is written out literally at the call site so the `onRoute` enumeration
 * sees a real declaration per route (a route without one denies). `POST` with `post: true` also
 * checks `sales.approve` in the controller (D5). No route takes a company id from the client:
 * the company comes from the caller's session (`X-Company-Id`, verified by the tenancy plugin).
 */
export declare const salesInvoicesRoutes: FastifyPluginAsyncZod;
