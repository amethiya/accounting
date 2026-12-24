import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD, type ForeignFixtures } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
import { AUDIT_ACTIONS } from '../../src/common/audit-contract.js';

/**
 * T-0207 — cross-tenant isolation sweep for the gaps the existing suites
 * leave open:
 *
 *   1. Session administration: `security-regressions.test.ts`'s B2 only
 *      proves a company-scope caller cannot read/revoke a PLATFORM user's
 *      sessions (`inScope` false because the target holds no matching scope
 *      at all). It does not cover the company-vs-DIFFERENT-company case —
 *      two ordinary tenants, neither platform — which is the shape every
 *      other module's cross-tenant test in this repo actually exercises.
 *   2. `GET /audit` (T-0207 finding 4 — the ticket's scope explicitly
 *      requires isolation "for every module: direct id access, lists,
 *      search, and any export," and nothing anywhere proved a company-A
 *      caller's `GET /api/v1/audit` never returns a company-B row).
 *
 * `tenancy-t0209-*` and `security-regressions.test.ts`'s B1/B3 already cover
 * tenancy's and rbac's own cross-tenant boundaries thoroughly; this file is
 * deliberately narrow to the two gaps above.
 */

let app: FastifyInstance;
let adminClient: Client;
let foreign: ForeignFixtures;

async function login(email: string, password: string): Promise<{ accessToken: string }> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login as ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { accessToken: string };
}

beforeAll(async () => {
  const pg = await import('pg');
  adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();
  foreign = await createForeignFixtures(adminClient, 'cross-tenant-sweep');

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
}, 30_000);

afterAll(async () => {
  await app.close();
  await adminClient.end();
});

describe('T-0207 — session administration, company-vs-company (not company-vs-platform)', () => {
  it("Company A's Business Owner cannot list a Company B (different tenant) user's sessions — 404, existence not disclosed", async () => {
    const { accessToken } = await login(demoEmail('business-owner'), DEMO_PASSWORD);
    const foreignOwner = await createScopedUser(adminClient, {
      tag: 'cross-tenant-sessions',
      roleSlug: 'business-owner',
      scopeType: 'company',
      scopeId: foreign.foreignCompanyId,
    });

    const res = await request(app.server)
      .get(`/api/v1/users/${foreignOwner.userId}/sessions`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(404);
  });

  it("Company A's Business Owner cannot revoke a Company B user's session — 404, existence not disclosed", async () => {
    const { accessToken } = await login(demoEmail('business-owner'), DEMO_PASSWORD);
    const foreignOwner = await createScopedUser(adminClient, {
      tag: 'cross-tenant-sessions-revoke',
      roleSlug: 'business-owner',
      scopeType: 'company',
      scopeId: foreign.foreignCompanyId,
    });

    const res = await request(app.server)
      .delete(`/api/v1/users/${foreignOwner.userId}/sessions/00000000-0000-0000-0000-000000000000`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(404);
  });

  it('(no regression) the Company B user can still read their own sessions through the same endpoint', async () => {
    const foreignOwner = await createScopedUser(adminClient, {
      tag: 'cross-tenant-sessions-self',
      roleSlug: 'business-owner',
      scopeType: 'company',
      scopeId: foreign.foreignCompanyId,
    });
    const { accessToken } = await login(foreignOwner.email, FIXTURE_PASSWORD);

    const res = await request(app.server)
      .get(`/api/v1/users/${foreignOwner.userId}/sessions`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
  });
});

interface AuditListItem {
  id: string;
  companyId: string | null;
  entityType: string | null;
  entityId: string | null;
}

describe('T-0207 finding 4 — GET /audit cross-tenant isolation', () => {
  it("a company-A caller's GET /audit never returns a company-B (foreign) row — not in the list, and not findable by direct entityId filter", async () => {
    // A distinctive, real audit row scoped entirely to the foreign company —
    // written directly (owner connection, bypasses RLS) exactly like
    // `seed-demo.ts` does, since this is fixture setup, not the thing under
    // test.
    const marker = await adminClient.query<{ id: string }>(
      `INSERT INTO audit_log (scope_type, scope_id, company_id, action, entity_type, entity_id)
       VALUES ('company', $1, $2, $3, 'company', $4)
       RETURNING id`,
      [foreign.foreignCompanyId, foreign.foreignCompanyId, AUDIT_ACTIONS.COMPANY_UPDATED, foreign.foreignCompanyId],
    );
    expect(marker.rows).toHaveLength(1);

    const { accessToken } = await login(demoEmail('business-owner'), DEMO_PASSWORD);

    // Broad list: the foreign company's row must not appear anywhere in it.
    const listRes = await request(app.server)
      .get('/api/v1/audit')
      .query({ pageSize: 200 })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(listRes.status).toBe(200);
    const rows = (listRes.body as { data: AuditListItem[] }).data;
    expect(rows.some((r) => r.companyId === foreign.foreignCompanyId)).toBe(false);
    expect(rows.some((r) => r.entityId === foreign.foreignCompanyId && r.entityType === 'company')).toBe(false);

    // Targeted lookup: filtering directly by the foreign entity's id must
    // come back empty — not just absent from a page, genuinely 0 total
    // (existence not disclosed), even though the row demonstrably exists.
    const filteredRes = await request(app.server)
      .get('/api/v1/audit')
      .query({ entityType: 'company', entityId: foreign.foreignCompanyId })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(filteredRes.status).toBe(200);
    const filtered = filteredRes.body as { data: AuditListItem[]; total: number };
    expect(filtered.total).toBe(0);
    expect(filtered.data).toHaveLength(0);

    // Control: the foreign company's OWN scoped caller sees it fine through
    // the exact same endpoint and filter — proves the isolation above is a
    // genuine tenancy boundary, not an unrelated bug hiding the row from
    // everyone.
    const foreignOwner = await createScopedUser(adminClient, {
      tag: 'audit-cross-tenant-control',
      roleSlug: 'business-owner',
      scopeType: 'company',
      scopeId: foreign.foreignCompanyId,
    });
    const { accessToken: foreignToken } = await login(foreignOwner.email, FIXTURE_PASSWORD);
    const ownRes = await request(app.server)
      .get('/api/v1/audit')
      .query({ entityType: 'company', entityId: foreign.foreignCompanyId })
      .set('Authorization', `Bearer ${foreignToken}`);
    expect(ownRes.status).toBe(200);
    const own = ownRes.body as { data: AuditListItem[]; total: number };
    expect(own.total).toBe(1);
    expect(own.data[0]!.id).toBe(String(marker.rows[0]!.id));
  });
});
