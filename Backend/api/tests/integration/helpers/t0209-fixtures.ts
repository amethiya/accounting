import type { Client } from 'pg';

import { hashPassword } from '../../../src/lib/password.js';

/**
 * Shared fixture helpers for the T-0209 (tenancy routes completion) and
 * T-0207 (RBAC matrix) test suites. Every function here uses the OWNER
 * connection (`DATABASE_MIGRATION_URL`, bypasses RLS) — exactly like
 * `seed-demo.ts` and `tenancy.rls.test.ts`'s own fixture setup — because
 * this is test setup, not the thing under test.
 */

export interface DemoIds {
  partnerId: string;
  caFirmId: string;
  companyAId: string;
  companyBId: string;
}

/** Reads the ids of the single demo partner/CA-firm/two companies `seed-demo.ts` creates. */
export async function loadDemoIds(adminClient: Client): Promise<DemoIds> {
  const partner = await adminClient.query<{ id: string }>(`SELECT id FROM partners WHERE slug = 'demo-partner'`);
  const caFirm = await adminClient.query<{ id: string }>(`SELECT id FROM ca_firms WHERE name = 'Demo CA Firm'`);
  const companyA = await adminClient.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company A'`);
  const companyB = await adminClient.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company B'`);
  const p = partner.rows[0];
  const c = caFirm.rows[0];
  const a = companyA.rows[0];
  const b = companyB.rows[0];
  if (!p || !c || !a || !b) {
    throw new Error('Demo seed data not found — run `pnpm db:seed` before this suite.');
  }
  return { partnerId: p.id, caFirmId: c.id, companyAId: a.id, companyBId: b.id };
}

export async function demoUserId(adminClient: Client, roleSlug: string): Promise<string> {
  const row = await adminClient.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [
    `demo-${roleSlug}@demo.booksERP.test`,
  ]);
  const r = row.rows[0];
  if (!r) throw new Error(`Demo user for role "${roleSlug}" not found.`);
  return r.id;
}

export interface ForeignFixtures {
  foreignPartnerId: string;
  foreignCaFirmId: string;
  foreignCompanyId: string;
}

/** A second partner/CA-firm/company, completely unrelated to the demo seed's single partner — for cross-tenant/containment tests. */
export async function createForeignFixtures(adminClient: Client, tag: string): Promise<ForeignFixtures> {
  const partner = await adminClient.query<{ id: string }>(
    `INSERT INTO partners (name, slug) VALUES ($1, $2) RETURNING id`,
    [`Foreign Partner ${tag}`, `foreign-partner-${tag}-${Date.now()}`],
  );
  const foreignPartnerId = partner.rows[0]!.id;
  const caFirm = await adminClient.query<{ id: string }>(
    `INSERT INTO ca_firms (name, partner_id) VALUES ($1, $2) RETURNING id`,
    [`Foreign CA Firm ${tag}`, foreignPartnerId],
  );
  const foreignCaFirmId = caFirm.rows[0]!.id;
  const company = await adminClient.query<{ id: string }>(
    `INSERT INTO companies (name, partner_id, ca_firm_id, state_code) VALUES ($1, $2, $3, '27') RETURNING id`,
    [`Foreign Company ${tag}`, foreignPartnerId, foreignCaFirmId],
  );
  const foreignCompanyId = company.rows[0]!.id;
  return { foreignPartnerId, foreignCaFirmId, foreignCompanyId };
}

/** Fixed password for every user this helper creates. */
export const FIXTURE_PASSWORD = 'Fixture@98765';

export interface CreatedUser {
  userId: string;
  email: string;
}

/** A fresh user with exactly one role assignment in the given scope. */
export async function createScopedUser(
  adminClient: Client,
  opts: { tag: string; roleSlug: string; scopeType: 'platform' | 'partner' | 'ca_firm' | 'company'; scopeId: string | null },
): Promise<CreatedUser> {
  const email = `t0209-${opts.tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const passwordHash = await hashPassword(FIXTURE_PASSWORD);
  const userRow = await adminClient.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, status) VALUES ($1, $2, $3, 'active') RETURNING id`,
    [email, passwordHash, `T0209 Fixture ${opts.tag}`],
  );
  const userId = userRow.rows[0]!.id;
  const roleRow = await adminClient.query<{ id: string }>(`SELECT id FROM roles WHERE slug = $1 AND partner_id IS NULL`, [
    opts.roleSlug,
  ]);
  const roleId = roleRow.rows[0]?.id;
  if (!roleId) throw new Error(`Role "${opts.roleSlug}" not found — run the RBAC seed first.`);
  await adminClient.query(
    `INSERT INTO user_role_assignments (user_id, role_id, scope_type, scope_id) VALUES ($1, $2, $3, $4)`,
    [userId, roleId, opts.scopeType, opts.scopeId],
  );
  return { userId, email };
}

/** Adds a SECOND role assignment to an existing user, to create an ambiguous (>1 assignment) acting scope. */
export async function addSecondAssignment(
  adminClient: Client,
  userId: string,
  roleSlug: string,
  scopeType: 'platform' | 'partner' | 'ca_firm' | 'company',
  scopeId: string | null,
): Promise<void> {
  const roleRow = await adminClient.query<{ id: string }>(`SELECT id FROM roles WHERE slug = $1 AND partner_id IS NULL`, [
    roleSlug,
  ]);
  const roleId = roleRow.rows[0]?.id;
  if (!roleId) throw new Error(`Role "${roleSlug}" not found.`);
  await adminClient.query(
    `INSERT INTO user_role_assignments (user_id, role_id, scope_type, scope_id) VALUES ($1, $2, $3, $4)`,
    [userId, roleId, scopeType, scopeId],
  );
}

/** A throwaway user with no role assignments at all — a valid membership target that grants nothing. */
export async function createBareUser(adminClient: Client, tag: string): Promise<CreatedUser> {
  const email = `t0209-bare-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const passwordHash = await hashPassword(FIXTURE_PASSWORD);
  const userRow = await adminClient.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, status) VALUES ($1, $2, $3, 'active') RETURNING id`,
    [email, passwordHash, `T0209 Bare ${tag}`],
  );
  return { userId: userRow.rows[0]!.id, email };
}
