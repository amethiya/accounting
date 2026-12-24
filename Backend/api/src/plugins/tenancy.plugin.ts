import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import type { PoolClient } from 'pg';

import { takeAfterCommit, trackRequestClient } from '../common/after-commit.js';
import type { AdmissionVia, ScopeType, TenancyContext } from '../common/context.js';
import { AppError } from '../common/errors.js';
import { pool } from '../db/client.js';
import { findOpenWindow } from '../modules/support-access/support-access.service.js';
import { resolveCompanyAdmission, type RestoreVars } from '../modules/tenancy/tenancy.admission.js';
import { findCaFirmById, findCompanyById, holdsAssignmentInScope, mySingleAssignment } from '../modules/tenancy/tenancy.repository.js';
import { setSessionVars } from '../modules/tenancy/tenancy.session.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NEUTRAL_TENANCY: TenancyContext = {
  scopeType: 'company',
  scopeId: null,
  companyId: null,
  partnerId: null,
  caFirmId: null,
  via: null,
};

/** The session shape while a request is still being resolved: user known, no scope yet. */
function bootstrapVars(userId: string): RestoreVars {
  return { userId, scopeType: null, companyId: null, partnerId: null, caFirmId: null };
}

/**
 * Parses `X-Scope` (T-0601 D6): `platform`, `partner:<uuid>` or `ca_firm:<uuid>`.
 * `company:<id>` is deliberately not accepted: a company is selected with
 * `X-Company-Id`, which goes through admission.
 */
function parseScopeHeader(value: string): { scopeType: Exclude<ScopeType, 'company'>; scopeId: string | null } {
  const invalid = () =>
    new AppError('TENANCY_SCOPE_HEADER_INVALID', undefined, {
      fieldIssues: { 'x-scope': [{ code: 'FORMAT_INVALID' }] },
    });
  if (value === 'platform') return { scopeType: 'platform', scopeId: null };
  const [type, id, ...rest] = value.split(':');
  if (rest.length > 0 || !id || !UUID_RE.test(id)) throw invalid();
  if (type === 'partner' || type === 'ca_firm') return { scopeType: type, scopeId: id };
  throw invalid();
}

function companyForbidden(): AppError {
  return new AppError('TENANCY_COMPANY_FORBIDDEN');
}

/**
 * Resolves and applies the RLS session variables for a caller acting in a
 * specific, already-admitted company (`via` = the assignment that admitted
 * them, T-0601 D2). Shared by the `X-Company-Id` header branch and B7's
 * single-assignment resolution below, so both paths set the session
 * variables identically (scope first without `partner_id`, so the company
 * read below is itself RLS-valid, then again with the company's
 * `partner_id` once known). The result is always a plain company session,
 * whichever tier admitted the caller, so no business-table policy changes.
 */
async function resolveCompanyScope(
  client: PoolClient,
  userId: string,
  companyId: string,
  via: AdmissionVia,
): Promise<TenancyContext> {
  await setSessionVars(client, { userId, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
  const company = await findCompanyById(client, companyId);
  if (!company) {
    // A role assignment pointed at a company row that no longer exists —
    // treat exactly like "no access" rather than leaking that distinction.
    throw companyForbidden();
  }
  // Acting AS a company is never acting AS a ca_firm, even when that company
  // has a `ca_firm_id` assigned (T-0209) — that column names which CA firm is
  // engaged to do this company's books, not a scope the caller is acting in.
  await setSessionVars(client, { userId, scopeType: 'company', companyId, partnerId: company.partnerId, caFirmId: null });
  return { scopeType: 'company', scopeId: companyId, companyId, partnerId: company.partnerId, caFirmId: null, via };
}

/**
 * Applies the RLS session for a partner / ca_firm / platform acting scope.
 * T-0209: a ca_firm-scoped caller sets `app.ca_firm_id` so migration 0004's
 * RLS branches can see it; every other scope passes `caFirmId: null`.
 */
async function applyNonCompanyScope(
  client: PoolClient,
  userId: string,
  scopeType: ScopeType,
  scopeId: string | null,
): Promise<TenancyContext> {
  const partnerId = scopeType === 'partner' ? scopeId : null;
  const caFirmId = scopeType === 'ca_firm' ? scopeId : null;
  await setSessionVars(client, { userId, scopeType, companyId: null, partnerId, caFirmId });
  return { scopeType, scopeId, companyId: null, partnerId, caFirmId, via: null };
}

/** An accounting firm the platform has stopped. Read under the firm's own session, which may always see its own row. */
async function isStoppedFirm(client: PoolClient, tenancy: TenancyContext): Promise<boolean> {
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId) return false;
  const firm = await findCaFirmById(client, tenancy.scopeId);
  return firm !== null && firm.status !== 'active';
}

/** Admission then session setup; `null` admission is the single, undifferentiated "no access". */
async function admitCompany(client: PoolClient, userId: string, companyId: string): Promise<TenancyContext> {
  const admission = await resolveCompanyAdmission(client, userId, companyId, bootstrapVars(userId));
  if (!admission) throw companyForbidden();
  const tenancy = await resolveCompanyScope(client, userId, companyId, admission.via);
  // M46: platform staff see a company's books only inside a window the company approved. Asked on every request, never
  // cached, so ending the window bites at once.
  if (admission.via.scopeType !== 'platform') return tenancy;
  const supportAccess = await findOpenWindow(client, userId, companyId);
  return supportAccess ? { ...tenancy, supportAccess } : tenancy;
}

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
export const tenancyPlugin: FastifyPluginAsync = fp(async (app) => {
  app.addHook('onRequest', async (request) => {
    if (!request.auth) {
      // Public route (e.g. /health) — auth.plugin never ran for it, so there
      // is no caller to scope. Fail closed by giving it an inert context
      // rather than skipping the decoration.
      request.tenancy = NEUTRAL_TENANCY;
      return;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await setSessionVars(client, {
        userId: request.auth.userId,
        scopeType: null,
        companyId: null,
        partnerId: null,
        caFirmId: null,
      });

      const rawHeader = request.headers['x-company-id'];
      const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
      const rawScope = request.headers['x-scope'];
      const scopeHeader = Array.isArray(rawScope) ? rawScope[0] : rawScope;

      if (header !== undefined && scopeHeader !== undefined) {
        throw new AppError('TENANCY_SCOPE_CONFLICT');
      }

      if (header !== undefined) {
        if (!header || !UUID_RE.test(header)) {
          throw new AppError('REQUEST_COMPANY_ID_INVALID', undefined, {
            fieldIssues: { 'x-company-id': [{ code: 'UUID_INVALID' }] },
          });
        }

        // T-0205 AC 1: rejected before any other query runs. Admission
        // (T-0601, #34) reads `user_role_assignments` (no RLS) plus the
        // engagement tables under a temporary platform session, so it does not
        // depend on any session variable having been set for the request.
        request.tenancy = await admitCompany(client, request.auth.userId, header);
      } else if (scopeHeader !== undefined) {
        // T-0601 D6: explicit selection of a non-company scope. It must name a
        // scope where the caller holds at least one assignment (exact match);
        // the check reads the real assignments, never anything client-supplied.
        const wanted = parseScopeHeader(scopeHeader);
        const held = await holdsAssignmentInScope(client, request.auth.userId, wanted.scopeType, wanted.scopeId);
        if (!held) throw new AppError('TENANCY_SCOPE_FORBIDDEN');
        request.tenancy = await applyNonCompanyScope(client, request.auth.userId, wanted.scopeType, wanted.scopeId);
        if (await isStoppedFirm(client, request.tenancy)) throw new AppError('TENANCY_FIRM_STOPPED');
      } else {
        // B7 fix: resolve the caller's own scope from their actual
        // assignments when no header selects one — the same single-assignment
        // rule `auth.service.ts`'s `resolveDefaultScope` applies at login. A
        // user holding more than one assignment stays ambiguous (falls
        // through to the neutral company/null scope below) and selects
        // explicitly with `X-Company-Id` or `X-Scope`; scope-independent
        // routes (`GET /companies`, `GET /me/*`) work from the neutral scope.
        const only = await mySingleAssignment(client, request.auth.userId);
        if (only?.scopeType === 'company' && only.scopeId) {
          request.tenancy = await admitCompany(client, request.auth.userId, only.scopeId);
        } else if (only && only.scopeType !== 'company') {
          request.tenancy = await applyNonCompanyScope(client, request.auth.userId, only.scopeType, only.scopeId);
          // Nobody chose the firm here, so a stopped one is not an error: the person can still read their own profile and
          // `/me/scopes`, which says why nothing else opens.
          if (await isStoppedFirm(client, request.tenancy)) {
            await setSessionVars(client, bootstrapVars(request.auth.userId));
            request.tenancy = NEUTRAL_TENANCY;
          }
        } else {
          await setSessionVars(client, bootstrapVars(request.auth.userId));
          request.tenancy = NEUTRAL_TENANCY;
        }
      }

      request.pg = client;
      request.afterCommit = trackRequestClient(client);
    } catch (err) {
      // No `resetSessionVars` call here: ROLLBACK already discarded the
      // `is_local` session variables (see the plugin doc comment above), so
      // resetting them again before release would be an inert no-op.
      await client.query('ROLLBACK').catch(() => undefined);
      takeAfterCommit(client);
      client.release();
      throw err;
    }
  });

  // Marks the transaction for ROLLBACK when anything later in the request
  // (a preHandler, the route handler, rbac's permission check, ...) throws.
  app.addHook('onError', async (request) => {
    if (request.pg) request.pgFailed = true;
  });

  // D1/D3: finalise BEFORE the response is written. `onSend` runs for every
  // non-hijacked reply (JSON, buffer, stream), so a 2xx always means committed.
  // A COMMIT failure becomes a 500 envelope; the error reply re-enters onSend
  // and the `pgFinalized` guard makes that second pass a no-op.
  app.addHook('onSend', async (request, _reply, payload) => {
    await finalizeRequestTransaction(request, { throwOnFailure: true });
    return payload;
  });

  // Safety net only (D2): anything not finalised in `onSend` — an aborted
  // socket, a hijacked reply that never called the helper — ends here.
  app.addHook('onResponse', async (request) => {
    await finalizeRequestTransaction(request, { throwOnFailure: false });
  });
});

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
export async function finalizeRequestTransaction(
  request: FastifyRequest,
  opts: { throwOnFailure?: boolean } = {},
): Promise<void> {
  const client = request.pg;
  if (!client || request.pgFinalized) return;
  request.pgFinalized = true;
  const rollingBack = request.pgFailed === true;
  // Set when finalizing fails, so the possibly-broken connection is destroyed
  // rather than returned to the pool.
  let finalizeError: Error | undefined;
  let committed = false;
  try {
    await client.query(rollingBack ? 'ROLLBACK' : 'COMMIT');
    committed = !rollingBack;
  } catch (err) {
    finalizeError = err instanceof Error ? err : new Error(String(err));
    request.log.error({ err }, 'tenancy.plugin: failed to finalize the per-request transaction');
    await client.query('ROLLBACK').catch(() => undefined);
    if (opts.throwOnFailure && !rollingBack) {
      throw new AppError('INTERNAL_UNEXPECTED');
    }
  } finally {
    client.release(finalizeError);
  }

  // T-0708: only now, with the data durable, run the post-commit actions. A
  // rollback (or a failed COMMIT) discards them. They are best-effort: the
  // response must not turn into an error after a successful commit.
  const actions = takeAfterCommit(client);
  if (!committed) return;
  for (const action of actions) {
    try {
      await action();
    } catch (err) {
      request.log.warn({ err }, 'tenancy.plugin: a post-commit action failed');
    }
  }
}
