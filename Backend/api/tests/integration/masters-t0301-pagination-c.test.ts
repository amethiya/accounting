import type { FastifyInstance } from 'fastify';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';

/**
 * T-0301 AC 10 — pagination/sort/status/search, the final 3 of 8 resources:
 * `tax-rates`, `hsn-codes`, `expense-categories`. See
 * `masters-t0301-pagination.test.ts` (ledger-groups, parties) and
 * `masters-t0301-pagination-b.test.ts` (ledgers, items, bank-accounts) for
 * the other five — split across three files/`buildApp()` instances purely
 * for the ticket's "Rate-limit budget" note (100 req/min/instance).
 *
 * `hsn-codes` is the one resource here whose `search` field is NOT `name`
 * (its columns are `code`/`kind`/`description`; `code` must be digits-only
 * per the schema, so the human-readable, searchable label lives in
 * `description` instead — see the per-resource `search` table in the
 * ticket's Endpoints section).
 */

let app: FastifyInstance;
let demo: DemoIds;
let token: string;

const TAG = `pgc-${Date.now()}`;

// A fresh, collision-free digit-only HSN code per call — `hsn_codes` is
// unique on (company_id, code) regardless of status, and codes must be
// digits only (4/6/8 digits for kind=hsn). Same pattern as
// `masters-t0301-audit.test.ts`'s `nextHsnCode()`.
let hsnCodeCounter = 0;
function nextHsnCode(): string {
  hsnCodeCounter += 1;
  // 6 digits from TAG's timestamp + a 2-digit counter = 8 digits, a valid
  // `kind: 'hsn'` length (4/6/8) and unique both within this run and across
  // runs against this real, never-truncated local dev database.
  return `${TAG.replace(/\D/g, '').slice(-6)}${String(hsnCodeCounter).padStart(2, '0')}`;
}

beforeAll(async () => {
  const pg = await import('pg');
  const adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();
  demo = await loadDemoIds(adminClient);
  await adminClient.end();

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  token = await loginAs(app, 'super-admin');
}, 30_000);

afterAll(async () => {
  await app.close();
});

function create(resource: string, body: Record<string, unknown>) {
  return request(app.server)
    .post(`/api/v1/masters/${resource}`)
    .set('Authorization', `Bearer ${token}`)
    .set('X-Company-Id', demo.companyAId)
    .send(body);
}

function list(resource: string, query: Record<string, unknown>) {
  return request(app.server)
    .get(`/api/v1/masters/${resource}`)
    .query(query)
    .set('Authorization', `Bearer ${token}`)
    .set('X-Company-Id', demo.companyAId);
}

function setStatus(resource: string, id: string, status: 'active' | 'inactive') {
  return request(app.server)
    .patch(`/api/v1/masters/${resource}/${id}/status`)
    .set('Authorization', `Bearer ${token}`)
    .set('X-Company-Id', demo.companyAId)
    .send({ status });
}

/** `label` is the response field that carries the human-readable name this suite searches on and asserts equality against — `name` everywhere except `hsn-codes` (`description`). */
type Resource = 'tax-rates' | 'hsn-codes' | 'expense-categories';
const LABEL_FIELD: Record<Resource, 'name' | 'description'> = {
  'tax-rates': 'name',
  'hsn-codes': 'description',
  'expense-categories': 'name',
};

function bodyFor(resource: Resource, label: string): Record<string, unknown> {
  switch (resource) {
    case 'tax-rates':
      return { name: label, rate: '18' };
    case 'hsn-codes':
      return { code: nextHsnCode(), description: label };
    case 'expense-categories':
      return { name: label };
  }
}

describe.each(['tax-rates', 'hsn-codes', 'expense-categories'] as const)('T-0301 AC 10 — pagination on %s', (resource) => {
  const prefix = `${TAG} ${resource}`;
  const field = LABEL_FIELD[resource];

  beforeAll(async () => {
    for (let i = 0; i < 5; i += 1) {
      const res = await create(resource, bodyFor(resource, `${prefix} ${i}`));
      expect(res.status, JSON.stringify(res.body)).toBe(201);
    }
  }, 30_000);

  it('page boundaries and total/totalPages arithmetic', async () => {
    const page1 = await list(resource, { page: 1, pageSize: 2, search: prefix });
    expect(page1.status).toBe(200);
    expect(page1.body.total).toBe(5);
    expect(page1.body.totalPages).toBe(3);
    expect(page1.body.data).toHaveLength(2);

    const page3 = await list(resource, { page: 3, pageSize: 2, search: prefix });
    expect(page3.status).toBe(200);
    expect(page3.body.data).toHaveLength(1);
    expect(page3.body.total).toBe(5);

    const ids1 = page1.body.data.map((r: { id: string }) => r.id);
    const ids3 = page3.body.data.map((r: { id: string }) => r.id);
    expect(ids1.some((id: string) => ids3.includes(id))).toBe(false);
  });

  it('search narrows to an exact match', async () => {
    const res = await list(resource, { search: `${prefix} 2` });
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.data[0][field]).toBe(`${prefix} 2`);
  });

  it('an unlisted sort field is rejected 400 VALIDATION_FAILED', async () => {
    const res = await list(resource, { sort: 'notAField:asc' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('a search matching nothing is 200 with an empty data array, not an error', async () => {
    const res = await list(resource, { search: 'no-such-row-should-ever-match-this-string' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.total).toBe(0);
    expect(res.body.totalPages).toBe(1);
  });
});

describe.each(['tax-rates', 'hsn-codes', 'expense-categories'] as const)('T-0301 AC 10 — status filter on %s', (resource) => {
  const searchPrefix = `${TAG} Status ${resource}`;
  let activeId: string;
  let inactiveId: string;

  beforeAll(async () => {
    const a = await create(resource, bodyFor(resource, `${searchPrefix} Active`));
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    activeId = a.body.id;
    const b = await create(resource, bodyFor(resource, `${searchPrefix} Inactive`));
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    inactiveId = b.body.id;
    const deactivated = await setStatus(resource, inactiveId, 'inactive');
    expect(deactivated.status).toBe(200);
  }, 30_000);

  it('default (no status param) returns only active rows', async () => {
    const res = await list(resource, { search: searchPrefix });
    const ids = res.body.data.map((r: { id: string }) => r.id);
    expect(ids).toContain(activeId);
    expect(ids).not.toContain(inactiveId);
  });

  it('status=inactive returns only the inactive row', async () => {
    const res = await list(resource, { search: searchPrefix, status: 'inactive' });
    const ids = res.body.data.map((r: { id: string }) => r.id);
    expect(ids).not.toContain(activeId);
    expect(ids).toContain(inactiveId);
  });

  it('status=all returns both', async () => {
    const res = await list(resource, { search: searchPrefix, status: 'all' });
    const ids = res.body.data.map((r: { id: string }) => r.id);
    expect(ids).toContain(activeId);
    expect(ids).toContain(inactiveId);
  });
});
