import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { createForeignFixtures, loadDemoIds, type DemoIds, type ForeignFixtures } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
import { permissionsForRole, type PermissionKey } from '../../src/db/seeds/permission-matrix.js';

/**
 * Which partner and CA-firm roles reach a client company's masters.
 *
 * Open question #34 (these roles were refused at the door of every client
 * company) was settled by T-0601: a firm or partner role is admitted to a
 * company its firm or partner really serves, and its own permission keys then
 * decide. So on Demo Company A, which the demo firm serves, the answer follows
 * the role's keys, and on a company the caller has no link to it is still
 * `403 COMPANY_FORBIDDEN` before any key is looked at.
 */

let app: FastifyInstance;
let adminClient: Client;
let demo: DemoIds;
let foreign: ForeignFixtures;

beforeAll(async () => {
  const pg = await import('pg');
  adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();
  demo = await loadDemoIds(adminClient);
  foreign = await createForeignFixtures(adminClient, 'masters-tier');

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
}, 30_000);

afterAll(async () => {
  await app.close();
  await adminClient.end();
});

const OUTSIDE_ROLES = ['partner-admin', 'partner-staff', 'ca-owner', 'ca-manager', 'ca-staff', 'article-intern'] as const;

/** The success status when the role holds the key, otherwise a refusal from the permission check (not from the company check). */
function expectByKey(res: { status: number; body: { error?: { code?: string } } }, slug: string, key: PermissionKey, success: number): void {
  const detail = `${slug}: ${res.status} ${JSON.stringify(res.body)}`;
  if (permissionsForRole(slug).includes(key)) {
    expect(res.status, detail).toBe(success);
  } else {
    expect(res.status, detail).toBe(403);
    expect(res.body.error?.code, detail).toBe('FORBIDDEN');
  }
}

describe('partner and CA-firm roles on a client company they serve: their own keys decide', () => {
  it.each(OUTSIDE_ROLES)('%s: GET /masters/ledgers', async (slug) => {
    const token = await loginAs(app, slug);
    const res = await request(app.server)
      .get('/api/v1/masters/ledgers')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Company-Id', demo.companyAId);
    expectByKey(res, slug, 'masters.view', 200);
  });

  it.each(OUTSIDE_ROLES)('%s: POST /masters/ledger-groups', async (slug) => {
    const token = await loginAs(app, slug);
    const res = await request(app.server)
      .post('/api/v1/masters/ledger-groups')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Company-Id', demo.companyAId)
      .send({ name: `Outside Role Probe ${slug} ${Date.now()}`, nature: 'asset' });
    expectByKey(res, slug, 'masters.create', 201);
  });
});

describe('a company the caller has no link to is refused before any key is looked at', () => {
  it.each([...OUTSIDE_ROLES, 'business-owner'])('%s: GET /masters/ledgers is 403 COMPANY_FORBIDDEN', async (slug) => {
    const token = await loginAs(app, slug);
    const res = await request(app.server)
      .get('/api/v1/masters/ledgers')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Company-Id', foreign.foreignCompanyId);
    expect(res.status, JSON.stringify(res.body)).toBe(403);
    expect(res.body?.error?.code).toBe('COMPANY_FORBIDDEN');
  });
});

describe('platform and same-company roles reach the same company', () => {
  it('super-admin (platform scope): GET /masters/ledgers with Company A\'s X-Company-Id succeeds', async () => {
    const token = await loginAs(app, 'super-admin');
    const res = await request(app.server)
      .get('/api/v1/masters/ledgers')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Company-Id', demo.companyAId);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('business-owner (company scope, IS Company A): GET /masters/ledgers with Company A\'s X-Company-Id succeeds', async () => {
    const token = await loginAs(app, 'business-owner');
    const res = await request(app.server)
      .get('/api/v1/masters/ledgers')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Company-Id', demo.companyAId);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('business-owner (company scope, IS Company A): POST /masters/ledger-groups with Company A\'s X-Company-Id succeeds (201)', async () => {
    const token = await loginAs(app, 'business-owner');
    const res = await request(app.server)
      .post('/api/v1/masters/ledger-groups')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Company-Id', demo.companyAId)
      .send({ name: `Tier Gap Positive Control ${Date.now()}`, nature: 'asset' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
  });
});
