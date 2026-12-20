import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * The practice review queue (T-1101), under `/api/v1/practice`, `X-Scope:
 * ca_firm:<id>` required. The route key is necessary, never sufficient: the
 * service adds the staff rule and the per-module `.view` filter (D1, D2), and
 * RLS sits underneath. The firm guard is a `preValidation` hook so a caller
 * outside firm scope gets a typed 403 before the query is parsed.
 */
export declare const reviewQueueRoutes: FastifyPluginAsyncZod;
