import type { PoolClient } from 'pg';

import type { ScopeType } from '../../common/context.js';

/**
 * The four Postgres session variables migration 0001 defines and every
 * forced-RLS policy on companies / company_memberships / ca_firm_clients /
 * ca_firms / audit_log / user_sessions reads (see
 * backend/src/db/migrations/0001_rls_and_audit_guards.sql).
 *
 * Values are applied with `set_config(name, value, true)` rather than a bare
 * `SET LOCAL name = value` for two reasons: it accepts a bound query
 * parameter (an inline `SET LOCAL` cannot be parameterised, which would force
 * string-building a session variable from request input), and `true` for
 * `is_local` gives the exact same transaction-scoped lifetime `SET LOCAL`
 * has — the value is visible only until the enclosing transaction COMMITs or
 * ROLLBACKs, at which point Postgres discards it itself.
 *
 * That transaction-scoped lifetime is what makes this safe to use on a
 * pooled connection: nothing here has to "remember" to clean up for the
 * fail-closed guarantee to hold — once a request's transaction ends
 * (COMMIT or ROLLBACK), the variables are gone even if the same physical
 * connection is handed to the very next request. Because of that,
 * `tenancy.plugin.ts` does NOT call `resetSessionVars` after COMMIT/ROLLBACK
 * — by that point the values are already discarded, so the call would be an
 * inert no-op, not real defence in depth; it was removed for exactly that
 * reason. `resetSessionVars` below still exists for a caller that wants to
 * clear these explicitly outside of that transaction-boundary guarantee
 * (e.g. isolating a scenario directly in a test).
 *
 * `tests/integration/tenancy.rls.test.ts` proves real cross-tenant isolation
 * end-to-end over HTTP — valuable, but every request in that test still goes
 * through this module's own `set_config` calls, so it does not by itself
 * isolate the narrower pooled-connection-reuse guarantee described above
 * (that a stale `is_local` variable cannot survive from one transaction into
 * the next on the same physical connection); see that test file's header
 * comment for what does.
 */
export interface SessionVars {
  userId: string | null;
  scopeType: ScopeType | null;
  companyId: string | null;
  partnerId: string | null;
  /**
   * The active CA firm, when the resolved scope is `ca_firm` (T-0209).
   * `tenancy.plugin.ts` is the only call site that ever passes a non-null
   * value here — every other caller passes `null` explicitly, the same
   * discipline the other four variables already follow (no implicit
   * defaults). Read by migration 0004's `app_current_ca_firm()` and the
   * fourth branch it adds to the `ca_firms` RLS policy.
   */
  caFirmId: string | null;
}

const EMPTY_VARS: SessionVars = { userId: null, scopeType: null, companyId: null, partnerId: null, caFirmId: null };

/**
 * Applies `set_config(..., true)` for each of the five variables on the
 * given client. Must be called inside an open transaction (`BEGIN` already
 * issued) — with `is_local = true` outside a transaction, Postgres wraps the
 * single statement in its own implicit transaction that ends immediately
 * after, so the value would never be visible to a later statement.
 */
export async function setSessionVars(client: PoolClient, vars: Partial<SessionVars>): Promise<void> {
  await client.query('SELECT set_config($1, $2, true)', ['app.user_id', vars.userId ?? '']);
  await client.query('SELECT set_config($1, $2, true)', ['app.scope_type', vars.scopeType ?? '']);
  await client.query('SELECT set_config($1, $2, true)', ['app.company_id', vars.companyId ?? '']);
  await client.query('SELECT set_config($1, $2, true)', ['app.partner_id', vars.partnerId ?? '']);
  await client.query('SELECT set_config($1, $2, true)', ['app.ca_firm_id', vars.caFirmId ?? '']);
}

/** Explicit belt-and-braces reset, used before a client goes back to the pool. */
export async function resetSessionVars(client: PoolClient): Promise<void> {
  await setSessionVars(client, EMPTY_VARS);
}
