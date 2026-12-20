import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Practice cross-client requests (T-1803), under `/api/v1/practice/client-requests`, `X-Scope: ca_firm:<id>`
 * required, read-only. The route key `tasks.view` is necessary, never sufficient: the service adds the staff rule and
 * the link filter, and RLS sits underneath. The firm guard is a `preValidation` hook so any other scope gets a typed
 * 403 before the query is parsed.
 */
export declare const clientRequestsPracticeRoutes: FastifyPluginAsyncZod;
