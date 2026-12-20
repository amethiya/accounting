import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * The accounting API (T-0802), all under `/api/v1/accounting`. Every
 * `requiredPermission` is written out literally at the call site (never
 * defaulted), so T-0207's `onRoute` enumeration sees a real declaration per
 * route. All resolve against the admitting assignment's set for the
 * `X-Company-Id` company. The `COMPANY_REQUIRED` guard is a `preValidation`
 * hook so a company-less caller gets 403 before any body is parsed, and RLS
 * sits underneath. No route takes a company id from the client.
 *
 * Two routes check a second key in the controller: `POST /vouchers` with
 * `post: true` and `PUT /vouchers/:id` on a posted voucher both need
 * `accounting.approve` as well.
 */
export declare const accountingRoutes: FastifyPluginAsyncZod;
