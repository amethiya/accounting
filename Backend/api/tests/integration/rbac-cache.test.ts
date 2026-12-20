import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Importing this (for its named exports) also runs its top-level side
// effect — pointing src/config/env.ts at the real Postgres/Redis. See
// helpers/live-env.ts's doc comment: src/app.ts itself must only be reached
// via a dynamic `import()` below, inside `beforeAll`, never a static import
// in this file.
import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
// `import type` is erased entirely at compile time, so this does not violate
// the "app.js must only be reached via a dynamic import()" rule above.
import { readyTestApp } from './helpers/test-app.js';
import type { buildApp as BuildAppFn } from '../../src/app.js';

/**
 * Regression test for the platform-scope cache-invalidation fix
 * (rbac.service.ts / rbac.cache.ts): `assignRole`, `revokeAssignment`, and
 * `invalidateCacheForRole` (used by `updateRolePermissions`) now call
 * `invalidateAllCacheForUser` (SCAN+DEL over `perms:{userId}:*`) instead of a
 * single-key delete whenever the assignment/role being changed is
 * platform-scoped. A platform-scoped assignment contributes permissions to
 * every scope a user might query under (`reachableScopeCondition`,
 * rbac.repository.ts:128-135), so invalidating only the platform cache key
 * used to leave every other cached scope key stale for up to
 * CACHE_TTL_SECONDS (5 minutes, rbac.cache.ts).
 *
 * Both tests below follow the same shape: grant a role → read effective
 * permissions in a scope (priming the cache for that scope) → revoke the
 * grant → immediately re-read the SAME scope and assert the granted
 * permission is already gone. No wait, no TTL expiry — this is the
 * live-cache-reflects-the-revoke assertion, not "eventually consistent".
 *
 * Runs against the real, locally-running Postgres/Redis (docker-compose),
 * exactly like security-regressions.test.ts and tenancy.rls.test.ts.
 *
 * Actor is `demo-platform-admin`, deliberately NOT `demo-super-admin`: that
 * account is also used by security-regressions.test.ts (see
 * tenancy.rls.test.ts's own header comment for the exact hazard) — login
 * enforces a single active session per user (docs/open-questions.md #9), so
 * two files logging into the same account while vitest runs them in
 * parallel can have one file's login invalidate the other's session
 * mid-test. `platform-admin` holds `roles.edit`/`roles.view` at platform
 * scope (reaches every scope, same as super-admin, for this test's
 * purposes) without colliding with any other file's account usage.
 */

let adminClient: Client;
let app: FastifyInstance;
let buildApp: typeof BuildAppFn;

let companyAId: string;
let supportAgentRoleId: string; // platform-scope system role
let salesUserRoleId: string; // company-scope system role
let scratchUserId: string; // fresh user, no pre-existing role assignments

async function login(email: string): Promise<{ accessToken: string }> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  if (res.status !== 200) {
    throw new Error(`login as ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body as { accessToken: string };
}

beforeAll(async () => {
  const pg = await import('pg');
  adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();

  const companyRow = await adminClient.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company A'`);
  companyAId = companyRow.rows[0]!.id;

  const supportAgentRole = await adminClient.query<{ id: string }>(
    `SELECT id FROM roles WHERE slug = 'support-agent' AND partner_id IS NULL`,
  );
  supportAgentRoleId = supportAgentRole.rows[0]!.id;

  const salesUserRole = await adminClient.query<{ id: string }>(
    `SELECT id FROM roles WHERE slug = 'sales-user' AND partner_id IS NULL`,
  );
  salesUserRoleId = salesUserRole.rows[0]!.id;

  // A disposable, brand-new user with no assignments at all, so its
  // effective-permissions set is entirely attributable to whatever this
  // suite grants and revokes — never colliding with the shared demo seed
  // (same reasoning security-regressions.test.ts and tenancy.rls.test.ts use
  // for their own scratch fixtures).
  const { hashPassword } = await import('../../src/lib/password.js');
  const passwordHash = await hashPassword('Scratch@98765');
  const scratchEmail = `rbac-cache-scratch-${Date.now()}@test.local`;
  const userRow = await adminClient.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, status) VALUES ($1, $2, $3, 'active') RETURNING id`,
    [scratchEmail, passwordHash, 'RBAC Cache Scratch User'],
  );
  scratchUserId = userRow.rows[0]!.id;

  ({ buildApp } = await import('../../src/app.js'));
  app = buildApp();
  await readyTestApp(app);
}, 30_000);

afterAll(async () => {
  await app.close();
  // Deliberately not deleting the scratch user: both tests below revoke
  // every assignment they create, so no residue affects a later run; the row
  // itself is harmless, uniquely-named residue in the local dev database,
  // exactly like tenancy.rls.test.ts's fixture user.
  await adminClient.end();
});

describe('RBAC cache invalidation — revoke is reflected immediately, not after CACHE_TTL_SECONDS', () => {
  it('revoking a platform-scoped assignment invalidates every OTHER cached scope for that user too', async () => {
    const { accessToken } = await login(demoEmail('platform-admin'));

    // Grant support-agent (platform scope) to the scratch user.
    const assignRes = await request(app.server)
      .post(`/api/v1/users/${scratchUserId}/role-assignments`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ roleId: supportAgentRoleId, scopeType: 'platform' });
    expect(assignRes.status).toBe(201);
    const assignmentId = assignRes.body.id as string;

    // Prime the cache for a DIFFERENT scope (company) — exactly the scope
    // reachableScopeCondition says a platform grant also reaches into.
    const primeRes = await request(app.server)
      .get(`/api/v1/users/${scratchUserId}/effective-permissions`)
      .query({ scopeType: 'company', scopeId: companyAId })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(primeRes.status).toBe(200);
    // support-agent grants read-only (view, print) on every module, including company.
    expect(primeRes.body.permissions).toContain('company.view');

    // Revoke the platform assignment.
    const revokeRes = await request(app.server)
      .delete(`/api/v1/users/${scratchUserId}/role-assignments/${assignmentId}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(revokeRes.status).toBe(204);

    // Immediately re-read the SAME company scope primed above — no wait, no
    // TTL expiry. Before the fix, only `perms:{userId}:platform:null` was
    // invalidated, so this would incorrectly still return company.view from
    // the stale `perms:{userId}:company:{companyAId}` cache entry for up to
    // 5 minutes.
    const afterRes = await request(app.server)
      .get(`/api/v1/users/${scratchUserId}/effective-permissions`)
      .query({ scopeType: 'company', scopeId: companyAId })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(afterRes.status).toBe(200);
    expect(afterRes.body.permissions).toEqual([]);
  });

  it('revoking a company-scoped assignment invalidates that scope\'s own cache entry immediately', async () => {
    const { accessToken } = await login(demoEmail('platform-admin'));

    const assignRes = await request(app.server)
      .post(`/api/v1/users/${scratchUserId}/role-assignments`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ roleId: salesUserRoleId, scopeType: 'company', scopeId: companyAId });
    expect(assignRes.status).toBe(201);
    const assignmentId = assignRes.body.id as string;

    // Prime the cache for that same company scope.
    const primeRes = await request(app.server)
      .get(`/api/v1/users/${scratchUserId}/effective-permissions`)
      .query({ scopeType: 'company', scopeId: companyAId })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(primeRes.status).toBe(200);
    expect(primeRes.body.permissions).toContain('sales.view');

    const revokeRes = await request(app.server)
      .delete(`/api/v1/users/${scratchUserId}/role-assignments/${assignmentId}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(revokeRes.status).toBe(204);

    // Immediately re-read the same company scope — must already be gone.
    const afterRes = await request(app.server)
      .get(`/api/v1/users/${scratchUserId}/effective-permissions`)
      .query({ scopeType: 'company', scopeId: companyAId })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(afterRes.status).toBe(200);
    expect(afterRes.body.permissions).toEqual([]);
  });
});
