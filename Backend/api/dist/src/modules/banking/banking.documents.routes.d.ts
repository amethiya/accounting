import './banking.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Receipts and payments (T-1603), full `/banking/...` paths. Every `requiredPermission` is written out literally at
 * the call site so the `onRoute` enumeration sees a real declaration per route (a route without one denies).
 * `POST/PUT` with `post: true` also check `banking.approve` in the controller (D4). No route takes a company id from
 * the client: the company comes from the caller's session (`X-Company-Id`). `/banking/defaults` is static and wins
 * over `/banking/:type`; the Sales User routes under `/banking/invoice-receipts` are in banking.sales-receipts.routes.ts.
 */
export declare const bankingDocumentsRoutes: FastifyPluginAsyncZod;
