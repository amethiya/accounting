import type { FastifyInstance } from 'fastify';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-0301 AC 5 — the `COMPANY_REQUIRED` guard (`masters.controller.ts`'s
 * `requireCompanyScope`, wired once from `masters.resource.ts`) on EVERY one
 * of the 45 masters routes, not just the two `GET /masters/ledgers` /
 * `GET /masters/parties` cases backend-dev spot-checked live. A
 * platform-scoped caller sending no `X-Company-Id` must get exactly
 * `403 COMPANY_REQUIRED` — never a `200` silently returning every company's
 * rows through `app_is_platform_scope()`'s RLS bypass (the "real hole" the
 * migration's own doc comment names, in `0006_masters.sql`).
 *
 * This guard is real and load-bearing (proven below by the mutation-proof
 * discipline), but it is not the ONLY thing standing between that hole and a
 * cross-tenant leak — it is the first of three layers. Even with the guard
 * hypothetically removed, every masters repository's queries filter with an
 * unconditional `company_id = $N`; a null company id then simply matches
 * nothing, so a GET would come back empty and a POST would hit a NOT NULL
 * violation rather than ever returning another tenant's row. And RLS itself
 * still applies to any caller that IS company-scoped. This guard is the
 * layer that turns "matches nothing / errors oddly" into a clean, correct
 * `403 COMPANY_REQUIRED` — it is necessary for the RIGHT status code and for
 * closing the hole cleanly, not the sole thing standing between the hole and
 * a leak.
 *
 * `requireCompanyScope` is wired as a `preValidation` hook (`companyGuard`
 * in `masters.resource.ts`) on every one of the five routes per resource —
 * deliberately NOT `preHandler`. Fastify's request lifecycle runs
 * `preValidation` BEFORE schema validation and `preHandler` after it, so a
 * `preHandler` guard would let Zod reject a malformed body with `400` before
 * the guard ever ran, handing a platform caller a `400` instead of the
 * `403 COMPANY_REQUIRED` T-0301 AC 5 requires — the company guard must win
 * that race regardless of what the caller sent. `BODY_BY` below supplies one
 * syntactically-valid (never business-rule-valid — the guard throws before
 * any business rule runs) body per resource for the sweep below; a second,
 * separate suite further down proves the malformed-body case explicitly
 * (a body that would fail Zod validation still gets `403`, not `400`).
 *
 * Load-bearing proof (done manually, per the ticket's mutation-proof
 * discipline, not encoded as an automated test here): commenting out the
 * `request.tenancy.companyId === null` branch in
 * `masters.controller.ts`'s `requireCompanyScope` turns every one of the
 * `it.each` cases below red (the platform caller then sees a real `200`/`201`
 * instead of `403`); restoring it turns the suite green again. See the
 * ticket handoff report for the exact before/after run.
 */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes: EnumeratedRoute[] = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const masterRoutes = allRoutes.filter((r) => r.url.startsWith('/api/v1/masters'));

const DUMMY_ID = '00000000-0000-0000-0000-000000000000';

/** One syntactically-Zod-valid create body per resource path segment — see module doc comment for why business validity doesn't matter here. */
const BODY_BY: Record<string, Record<string, unknown>> = {
  'ledger-groups': { name: 'Company Required Probe', nature: 'asset' },
  ledgers: { name: 'Company Required Probe', groupId: DUMMY_ID },
  parties: { name: 'Company Required Probe', partyType: 'customer', stateCode: '27' },
  items: { name: 'Company Required Probe', unit: 'PCS' },
  'bank-accounts': { name: 'Company Required Probe', accountNumber: '1234567890', ifsc: 'ABCD0123456' },
  'tax-rates': { name: 'Company Required Probe', rate: '18' },
  'hsn-codes': { code: '1234', description: 'Company Required Probe' },
  'expense-categories': { name: 'Company Required Probe' },
  'cost-centres': { name: 'Company Required Probe' },
};

function resourceOf(url: string): string {
  const match = /^\/api\/v1\/masters\/([a-z-]+)/.exec(url);
  if (!match?.[1]) throw new Error(`Could not extract resource segment from ${url}`);
  return match[1];
}

function fillParams(url: string): string {
  return url.replace(/:[A-Za-z0-9_]+/g, DUMMY_ID);
}

function bodyFor(route: EnumeratedRoute): Record<string, unknown> {
  if (route.method === 'GET') return {};
  if (route.url.endsWith('/status')) return { status: 'active' };
  if (route.method === 'POST') return BODY_BY[resourceOf(route.url)]!;
  // PATCH /:id — every update body schema is entirely optional fields.
  return {};
}

/** Dispatches to the right supertest method — avoids indexing `request(...)` dynamically, matching `t0207-route-matrix.ts`'s own `sendRequest` (TypeScript can't type a dynamically-indexed call). */
function sendRequest(server: FastifyInstance['server'], method: string, path: string): request.Test {
  switch (method) {
    case 'GET':
      return request(server).get(path);
    case 'POST':
      return request(server).post(path);
    case 'PATCH':
      return request(server).patch(path);
    default:
      throw new Error(`masters-t0301-company-required: unsupported HTTP method "${method}"`);
  }
}

let token: string;

beforeAll(async () => {
  // Logged in ONCE, cached — a fresh login per one of the 45 cases below
  // would double this file's request budget against `security.plugin.ts`'s
  // 100 req/min cap for no reason (every case uses the same role and the
  // cases run strictly sequentially within this file, so there is no
  // session-supersession risk in reusing one token across all of them).
  token = await loginAs(app, 'super-admin');
});

describe('T-0301 AC 5 — COMPANY_REQUIRED on all 45 masters routes (platform-scoped caller, no X-Company-Id)', () => {
  it('sanity: exactly 45 masters routes are live', () => {
    expect(masterRoutes).toHaveLength(45);
  });

  it.each(masterRoutes.map((r) => [`${r.method} ${r.url}`, r] as const))('%s -> 403 COMPANY_REQUIRED', async (_label, route) => {
    const path = fillParams(route.url);
    const body = bodyFor(route);
    const req = sendRequest(app.server, route.method, path).set('Authorization', `Bearer ${token}`);
    const res = route.method === 'GET' ? await req.send() : await req.send(body);

    expect(res.status, `${route.method} ${route.url}: expected 403, got ${res.status} ${JSON.stringify(res.body)}`).toBe(403);
    expect(res.body?.error?.code).toBe('COMPANY_REQUIRED');
    expect(res.body?.error?.message).toBe('An active company is required for this route.');
  });
});

/**
 * The guard's `preValidation` placement (see module doc comment) is only
 * provable by a body that Zod would actually reject — every case in the
 * sweep above sends a syntactically-VALID body, so it cannot distinguish
 * "guard ran first" from "guard ran after validation passed". This proves
 * the ordering directly: a platform caller with no `X-Company-Id` AND a
 * malformed body (missing every required field) still gets
 * `403 COMPANY_REQUIRED`, never Zod's `400 VALIDATION_FAILED` — the company
 * guard wins the race regardless of body validity.
 */
describe('T-0301 AC 5 — COMPANY_REQUIRED runs in preValidation: a malformed body does not preempt it', () => {
  it('POST /masters/parties with an empty body (fails Zod — name/partyType/stateCode all missing) and no X-Company-Id is still 403 COMPANY_REQUIRED, not 400', async () => {
    const res = await request(app.server).post('/api/v1/masters/parties').set('Authorization', `Bearer ${token}`).send({});
    expect(res.status, JSON.stringify(res.body)).toBe(403);
    expect(res.body?.error?.code).toBe('COMPANY_REQUIRED');
  });

  it('PATCH /masters/ledgers/:id/status with an invalid status value and no X-Company-Id is still 403 COMPANY_REQUIRED, not 400', async () => {
    const res = await request(app.server)
      .patch(`/api/v1/masters/ledgers/${DUMMY_ID}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'not-a-real-status' });
    expect(res.status, JSON.stringify(res.body)).toBe(403);
    expect(res.body?.error?.code).toBe('COMPANY_REQUIRED');
  });
});
