import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Client requests (T-1801), under `/api/v1/client-requests`, `X-Company-Id` required. Keys are the existing
 * `tasks.*` ones (Q-ROLE-04 A): read `tasks.view`, raise `tasks.create`, reply/resolve/cancel/reopen/edit
 * `tasks.edit`. The side of the caller (client or practice) comes from the admitting assignment, never the client;
 * the service enforces the side, kind, ownership and link-visibility rules. The company guard is a `preValidation`
 * hook so a company-less caller gets 403 before any body is parsed; RLS sits underneath.
 */
export declare const clientRequestsRoutes: FastifyPluginAsyncZod;
