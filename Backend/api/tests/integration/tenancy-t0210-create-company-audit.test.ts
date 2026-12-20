import type { FastifyInstance } from 'fastify';
import type { Client, PoolClient } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { demoUserId } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
import { AUDIT_ACTIONS } from '../../src/common/audit-contract.js';

/**
 * T-0210 (P0 regression) — `createCompany` (tenancy.service.ts) used to
 * write its audit entry via `auditWriter.record()`, which opens its OWN
 * pooled connection/transaction. That connection could never see the
 * company row `createCompany` had just inserted on the REQUEST's own
 * transaction (`request.pg`, open until `onResponse` — tenancy.plugin.ts)
 * but not yet committed, so `audit_log`'s FK to `companies` rejected the
 * insert every time — `POST /companies` 500'd unconditionally.
 *
 * The fix moved the audit write onto `recordOn` (transaction-bound, same
 * pattern T-0209's partner/CA-firm/membership mutations already used),
 * widened to include the newly-created company id so a partner-scope
 * caller's write still satisfies `audit_log_append`'s RLS check.
 *
 * Two reproductions, matching how `test-engineer` originally proved this bug
 * real (not a test-harness artifact):
 *   1. A full HTTP request through a real app instance.
 *   2. A direct `tenancy.service.createCompany` call on a real,
 *      never-rolled-back transaction — the service call proves the fix
 *      independent of the HTTP/route layer, and committing rather than
 *      rolling back mirrors what `tenancy.plugin.ts`'s `onResponse` hook
 *      does for a real request.
 */

let app: FastifyInstance;
let adminClient: Client;

beforeAll(async () => {
  const pg = await import('pg');
  adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
}, 30_000);

afterAll(async () => {
  await app.close();
  await adminClient.end();
});

async function login(email: string): Promise<{ accessToken: string }> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  if (res.status !== 200) throw new Error(`login as ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { accessToken: string };
}

interface AuditRow {
  action: string;
  company_id: string | null;
  actor_user_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  summary: unknown;
}

/**
 * Filtered by `action` as well as `entity_type`/`entity_id`: T-0301's
 * `mastersService.provisionCompanyDefaults` (called from inside
 * `createCompany`, in the same transaction) ALSO writes one row tagged
 * `entity_type = 'company'`/`entity_id = <company id>` — its own
 * `masters.defaults_provisioned` action, deliberately tied to the company it
 * provisioned. That is a second, real, expected row for the same company,
 * not a duplicate of this test's concern (the FK-violation regression on
 * `COMPANY_CREATED` specifically) — so this helper narrows to one action.
 */
async function auditRowsForCompany(companyId: string, action: string = AUDIT_ACTIONS.COMPANY_CREATED): Promise<AuditRow[]> {
  const res = await adminClient.query<AuditRow>(
    `SELECT action, company_id, actor_user_id, entity_type, entity_id, summary FROM audit_log
      WHERE entity_type = 'company' AND entity_id = $1 AND action = $2`,
    [companyId, action],
  );
  return res.rows;
}

describe('T-0210 — POST /companies no longer 500s, writes exactly one COMPANY_CREATED audit row', () => {
  it('HTTP: succeeds end-to-end and writes a correctly-shaped audit entry', async () => {
    const { accessToken } = await login(demoEmail('super-admin'));

    const res = await request(app.server)
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `T-0210 Regression Co ${Date.now()}`, stateCode: '27' });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeTruthy();

    const rows = await auditRowsForCompany(res.body.id);
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.action).toBe(AUDIT_ACTIONS.COMPANY_CREATED);
    expect(row.company_id).toBe(res.body.id);
    expect(row.entity_id).toBe(res.body.id);
    // No secret ever belongs in `summary`; a plain sanity check here, the
    // exhaustive sweep lives in tenancy-t0209-audit.test.ts.
    expect(JSON.stringify(row.summary).toLowerCase()).not.toContain('password');
  });

  it('direct service call, on a real never-rolled-back transaction, does not throw the FK violation', async () => {
    const { pool } = await import('../../src/db/client.js');
    const { setSessionVars } = await import('../../src/modules/tenancy/tenancy.session.js');
    const tenancyService = await import('../../src/modules/tenancy/tenancy.service.js');

    const userId = await demoUserId(adminClient, 'super-admin');
    const client: PoolClient = await pool.connect();
    let createdId: string | undefined;
    try {
      await client.query('BEGIN');
      await setSessionVars(client, { userId, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null });
      const currentTenancy = { scopeType: 'platform' as const, scopeId: null, companyId: null, partnerId: null, caFirmId: null, via: null };

      // Not wrapped in try/catch — a thrown error here is a genuine test
      // failure, exactly what the pre-fix code produced (the FK violation).
      const created = await tenancyService.createCompany(client, userId, currentTenancy, {
        name: `T-0210 Direct Regression Co ${Date.now()}`,
        partnerId: null,
        stateCode: '27',
      });
      createdId = created.id;

      // Committed, not rolled back — mirrors a real request/response cycle
      // (tenancy.plugin.ts's `onResponse` hook) rather than a test-only undo,
      // which is what makes this reproduction meaningful for an FK check.
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    expect(createdId).toBeDefined();
    const rows = await auditRowsForCompany(createdId!);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe(AUDIT_ACTIONS.COMPANY_CREATED);
  });
});
