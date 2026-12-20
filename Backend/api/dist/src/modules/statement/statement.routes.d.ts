import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * The six Statement Engine ingest routes (T-0402), all under
 * `/api/v1/statement`. Every `requiredPermission` is written out literally at
 * the call site (never defaulted or inferred), so T-0207's `onRoute`
 * enumeration sees a real declaration per route. All resolve against
 * `company` scope only; the `COMPANY_REQUIRED` guard (`preValidation`, so it
 * runs before any body/multipart handling) and RLS underneath are what stop a
 * platform-scoped caller with no active company — the permission key alone is
 * necessary, never sufficient. None takes a company id from the client.
 */
export declare const statementRoutes: FastifyPluginAsyncZod;
