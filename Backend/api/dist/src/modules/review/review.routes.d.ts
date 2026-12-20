import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * The review pipeline API (T-1001), all under `/api/v1/review`, `X-Company-Id`
 * required. TWO-KEY routes (D15): the rbac plugin needs a literal
 * `requiredPermission` per route, so every route declares `company.view`
 * (held by every company and firm role) and the SERVICE then requires the
 * document type's own `<module>.<action>` from the admitting assignment's set,
 * fail-closed (`403 RBAC_PERMISSION_MISSING { permission }`). The RBAC matrix
 * suite must treat these as two-key routes. The company guard is a
 * `preValidation` hook so a company-less caller gets 403 before any body is
 * parsed; RLS sits underneath. No route takes a company id from the client.
 */
export declare const reviewRoutes: FastifyPluginAsyncZod;
