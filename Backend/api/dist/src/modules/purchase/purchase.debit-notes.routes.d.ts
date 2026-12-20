import './purchase.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Debit notes, `/api/v1/purchase/debit-notes` and `POST /purchase/bills/:id/debit-note` (T-1405). Every
 * `requiredPermission` is written out literally at the call site so the `onRoute` enumeration sees a
 * real declaration per route (a route without one denies). The post route also needs the direct-post
 * gate in the controller. No route takes a company id from the client: the company comes from the
 * caller's session (`X-Company-Id`, verified by the tenancy plugin). There is no free-standing create:
 * every debit note starts from a bill.
 */
export declare const purchaseDebitNotesRoutes: FastifyPluginAsyncZod;
