import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
declare module 'fastify' {
    interface FastifyRequest {
        /**
         * A Postgres client checked out for the duration of this request, inside
         * an open transaction with the RLS session variables applied (see
         * modules/tenancy/tenancy.session.ts). Every query that must respect
         * tenant isolation — this module's and every later one's — should run
         * through this, not the pool-wide `db`/`pool` from db/client.ts.
         *
         * Undefined for a request with no `request.auth` (a public route, e.g.
         * health) — there is nothing to scope and no client is checked out.
         */
        pg?: PoolClient;
        /**
         * Actions to run once the request transaction has COMMITTED (T-0708), e.g.
         * a permission-cache invalidation. Dropped on ROLLBACK. Services register
         * through `afterCommit(client, fn)` in common/after-commit.ts; this is the
         * same list.
         */
        afterCommit?: Array<() => Promise<void>>;
        /** Set by the `onError` hook so finalisation knows to ROLLBACK instead of COMMIT. */
        pgFailed?: boolean;
        /** Set once `finalizeRequestTransaction` has run; makes it idempotent. */
        pgFinalized?: boolean;
    }
}
/**
 * T-0205 — validates `X-Company-Id` against the caller's assignments on
 * every request, and sets the four Postgres session variables migration
 * 0001's forced RLS policies read (HANDOFF §5.4, §9.8).
 *
 * ## Why this is safe with a pooled connection
 *
 * One client is checked out from `pool` per request (`pool.connect()`), one
 * transaction is opened on it (`BEGIN`), and the session variables are set
 * with `set_config(..., true)` — the `true` is `is_local`, giving the same
 * transaction-scoped lifetime as `SET LOCAL`. Postgres itself discards the
 * values the moment that transaction ends (COMMIT or ROLLBACK, in
 * `onSend` — before the response is written, T-0604) — before the client is
 * ever released back to `pool` —
 * so nothing here has to remember to "clean up" for the guarantee to hold:
 * the next request handed the same physical connection cannot see a prior
 * request's session variables even if nothing explicit reset them. Because
 * of that, this plugin does NOT call `resetSessionVars` after COMMIT/ROLLBACK
 * (it used to; removed as dead code — the variables are already gone by
 * then, see `tenancy.session.ts`'s doc comment on `resetSessionVars` for why
 * that call would be an inert no-op at that point in the lifecycle).
 *
 * `tests/integration/tenancy.rls.test.ts` proves real cross-tenant isolation
 * end-to-end over HTTP — two different companies' requests, fired
 * back-to-back through the full authenticated request path on a pool sized
 * to 1 connection, never see each other's data. That is valuable in its own
 * right, but every request in that test goes through this plugin's own
 * `set_config` calls before it queries anything, so it does NOT by itself
 * prove the narrower pooled-connection-reuse guarantee described above (that
 * a stale `is_local` variable cannot survive from one transaction into the
 * next on the same connection) — see that test file's own header comment
 * for what does establish that guarantee directly.
 *
 * ## Registration order
 *
 * Must be registered after `auth.plugin` (reads `request.auth`, set there)
 * and before `rbac.plugin` (reads `request.tenancy`, set here) — see the
 * ordering documented in common/context.ts.
 */
export declare const tenancyPlugin: FastifyPluginAsync;
/**
 * T-0604 — the single owner of the per-request client lifecycle (D2, D5).
 * Idempotent (guarded by `request.pgFinalized`): COMMITs unless `onError`
 * fired (`pgFailed`), in which case ROLLBACK; then releases the client exactly
 * once. With `throwOnFailure`, a COMMIT failure is logged and rethrown as an
 * INTERNAL AppError so the client never sees success for an uncommitted write.
 *
 * Postgres discards the `is_local` session variables at COMMIT/ROLLBACK, so no
 * explicit reset is needed before the client returns to the pool.
 */
export declare function finalizeRequestTransaction(request: FastifyRequest, opts?: {
    throwOnFailure?: boolean;
}): Promise<void>;
