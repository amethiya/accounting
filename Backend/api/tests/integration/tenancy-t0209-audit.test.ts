import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { createBareUser, loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
import { AUDIT_ACTIONS } from '../../src/common/audit-contract.js';

/**
 * T-0209 — one audit row per mutation, across all 7 new/touched mutation
 * paths this ticket adds or fixes: partner create/update, CA-firm
 * create/update, membership add/remove, and `PATCH /companies/:id` (T-0209
 * AC 7 — previously missing entirely). Correct `AUDIT_ACTIONS` constant, and
 * no secret key anywhere in `summary`.
 */

let app: FastifyInstance;
let adminClient: Client;
let demo: DemoIds;

const FORBIDDEN_SUMMARY_KEYS = ['password', 'passwordhash', 'password_hash', 'token', 'secret', 'mfasecret', 'recoverycode'];

function assertNoSecrets(summary: unknown, path = 'summary'): void {
  if (summary === null || typeof summary !== 'object') return;
  for (const [key, value] of Object.entries(summary as Record<string, unknown>)) {
    expect(FORBIDDEN_SUMMARY_KEYS, `${path}.${key} must not be a secret-looking key`).not.toContain(key.toLowerCase());
    assertNoSecrets(value, `${path}.${key}`);
  }
}

async function login(email: string): Promise<{ accessToken: string }> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  if (res.status !== 200) throw new Error(`login as ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { accessToken: string };
}

interface AuditRow {
  action: string;
  actor_user_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  summary: unknown;
}

/** Every audit row for this entity written after `sinceId`. */
async function auditRowsFor(entityType: string, entityId: string, sinceId: bigint): Promise<AuditRow[]> {
  const res = await adminClient.query<AuditRow>(
    `SELECT action, actor_user_id, entity_type, entity_id, summary FROM audit_log
      WHERE entity_type = $1 AND entity_id = $2 AND id > $3`,
    [entityType, entityId, sinceId],
  );
  return res.rows;
}

async function maxAuditId(): Promise<bigint> {
  const res = await adminClient.query<{ max: string | null }>(`SELECT MAX(id)::text AS max FROM audit_log`);
  return BigInt(res.rows[0]?.max ?? '0');
}

beforeAll(async () => {
  const pg = await import('pg');
  adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();
  demo = await loadDemoIds(adminClient);

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
}, 30_000);

afterAll(async () => {
  await app.close();
  await adminClient.end();
});

describe('T-0209 audit — one row per mutation, correct action, no secret in summary', () => {
  it('POST /partners writes PARTNER_CREATED', async () => {
    const { accessToken } = await login(demoEmail('super-admin'));
    const since = await maxAuditId();
    const res = await request(app.server)
      .post('/api/v1/partners')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Audit Test Partner', slug: `audit-test-partner-${Date.now()}` });
    expect(res.status).toBe(201);

    const rows = await auditRowsFor('partner', res.body.id, since);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe(AUDIT_ACTIONS.PARTNER_CREATED);
    assertNoSecrets(rows[0]!.summary);
  });

  it('PATCH /partners/:id writes PARTNER_UPDATED', async () => {
    const { accessToken } = await login(demoEmail('super-admin'));
    const since = await maxAuditId();
    const res = await request(app.server)
      .patch(`/api/v1/partners/${demo.partnerId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Demo Partner' });
    expect(res.status).toBe(200);

    const rows = await auditRowsFor('partner', demo.partnerId, since);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe(AUDIT_ACTIONS.PARTNER_UPDATED);
    assertNoSecrets(rows[0]!.summary);
  });

  it('POST /ca-firms writes CA_FIRM_CREATED', async () => {
    const { accessToken } = await login(demoEmail('super-admin'));
    const since = await maxAuditId();
    const res = await request(app.server)
      .post('/api/v1/ca-firms')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `Audit Test CA Firm ${Date.now()}` });
    expect(res.status).toBe(201);

    const rows = await auditRowsFor('ca_firm', res.body.id, since);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe(AUDIT_ACTIONS.CA_FIRM_CREATED);
    assertNoSecrets(rows[0]!.summary);
  });

  it('PATCH /ca-firms/:id writes CA_FIRM_UPDATED', async () => {
    const { accessToken } = await login(demoEmail('super-admin'));
    const since = await maxAuditId();
    const res = await request(app.server)
      .patch(`/api/v1/ca-firms/${demo.caFirmId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Demo CA Firm' });
    expect(res.status).toBe(200);

    const rows = await auditRowsFor('ca_firm', demo.caFirmId, since);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe(AUDIT_ACTIONS.CA_FIRM_UPDATED);
    assertNoSecrets(rows[0]!.summary);
  });

  it('POST and DELETE .../memberships write MEMBERSHIP_ADDED and MEMBERSHIP_REMOVED', async () => {
    const { accessToken } = await login(demoEmail('business-owner'));
    const target = await createBareUser(adminClient, 'audit-membership');

    const sinceAdd = await maxAuditId();
    const addRes = await request(app.server)
      .post(`/api/v1/companies/${demo.companyAId}/memberships`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ userId: target.userId });
    expect(addRes.status).toBe(201);

    const addRows = await auditRowsFor('company_membership', addRes.body.id, sinceAdd);
    expect(addRows).toHaveLength(1);
    expect(addRows[0]!.action).toBe(AUDIT_ACTIONS.MEMBERSHIP_ADDED);
    assertNoSecrets(addRows[0]!.summary);

    const sinceRemove = await maxAuditId();
    const removeRes = await request(app.server)
      .delete(`/api/v1/companies/${demo.companyAId}/memberships/${addRes.body.id}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(removeRes.status).toBe(204);

    const removeRows = await auditRowsFor('company_membership', addRes.body.id, sinceRemove);
    expect(removeRows).toHaveLength(1);
    expect(removeRows[0]!.action).toBe(AUDIT_ACTIONS.MEMBERSHIP_REMOVED);
    assertNoSecrets(removeRows[0]!.summary);
  });

  it('PATCH /companies/:id writes COMPANY_UPDATED (previously missing entirely — T-0209 AC 7)', async () => {
    const { accessToken } = await login(demoEmail('business-owner'));
    const since = await maxAuditId();
    const res = await request(app.server)
      .patch(`/api/v1/companies/${demo.companyAId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ legalName: 'Demo Company A Pvt Ltd' });
    expect(res.status).toBe(200);

    const rows = await auditRowsFor('company', demo.companyAId, since);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe(AUDIT_ACTIONS.COMPANY_UPDATED);
    assertNoSecrets(rows[0]!.summary);
  });
});
