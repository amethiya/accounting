import type { FastifyInstance } from 'fastify';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { accountNumberFor } from './helpers/account-number.js';
import { loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
import { findMasterIdByExactName, loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';

/**
 * T-0301 — cross-tenant isolation OVER HTTP (as distinct from
 * `masters-t0301-rls.test.ts`'s connection-level proof) on all eight
 * resources' list AND `:id` getter routes: a caller acting as company A must
 * never see, nor be able to prove the existence of, company B's rows. A
 * cross-company `:id` lookup is `404`, never `403` — HANDOFF's
 * "existence is not disclosed" rule, same as T-0209's own `ca_firms`/
 * `partners` cross-tenant getters.
 *
 * Both demo companies are already provisioned with the same 26/29/10/25
 * system rows under identical names (`seed-demo.ts` calls
 * `provisionCompanyDefaults` for both) — for the four resources this covers
 * (`ledger-groups`, `ledgers`, `tax-rates`, `expense-categories`) this file
 * reuses those existing, differently-`id`'d rows rather than creating new
 * ones. The other four resources (`parties`, `items`, `bank-accounts`,
 * `hsn-codes`) are not provisioned by default, so this file creates one
 * uniquely-tagged row per company for each.
 */

let app: FastifyInstance;
let demo: DemoIds;
let ownerToken: string;

const TAG = `xt-${Date.now()}`;

beforeAll(async () => {
  const pg = await import('pg');
  const adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();
  demo = await loadDemoIds(adminClient);
  await adminClient.end();

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  // Logged in ONCE — every case below acts as the same platform-scoped role,
  // and cases run strictly sequentially within this file (`fileParallelism:
  // false`, vitest.config.ts), so there is no session-supersession risk in
  // sharing one token.
  ownerToken = await loginAs(app, 'super-admin');
}, 30_000);

afterAll(async () => {
  await app.close();
});

interface ResourceCase {
  resource: string;
  /** Returns the id of a row that exists in `companyId`, uniquely identifiable — either an existing system row or one freshly created here. Memoized below (see `idInCompanyCached`) — each of this file's three `it.each` blocks calls this per resource/company pair, and the four resources that CREATE a row (rather than looking up an existing system one) use a fixed, file-wide-unique name/code, so an unmemoized second call would 409 on its own first call's row. */
  idInCompany: (companyId: string, token: string) => Promise<string>;
  /**
   * Query for the list-route case (first `it.each` below). Every case sets
   * this explicitly to a `search`-narrowed, `createdAt:desc`-sorted query —
   * this is a real, never-truncated local dev database, and OTHER test
   * files (`masters-t0301-rls.test.ts`, `masters-t0301-money.test.ts`, ...)
   * routinely create their own throwaway rows under every one of these
   * resources, including `ledger-groups` and `expense-categories`, which
   * were originally assumed "stable, only system rows, safe to page through
   * unbounded" — that assumption was wrong: by 2026-08-26 both had 40+
   * same-day rows sorting ahead of the target system row under default
   * `name asc` order, on the exact same trajectory `parties`/`items`/
   * `bank-accounts`/`hsn-codes` already failed on. There is no resource in
   * this file that is actually immune to accumulation, so there is no
   * unbounded-window default left — every case narrows by `search` (a
   * system row's own exact name, or `TAG` for a freshly-created fixture row
   * — see each `idInCompany` below) with `sort: createdAt:desc` as the
   * self-healing tiebreak, so page 1 always contains the target row
   * regardless of how many older rows share a similar name. Same fix
   * already applied to `tenancy-t0209-containment.test.ts`'s analogous case.
   *
   * Exception: `tax-rates` is the one resource NOT sortable by `createdAt`
   * (see `TAX_RATE_SORT` in masters.service.ts and the per-resource
   * sortable-field table in docs/tickets/T-0301-masters.md, lines 338-347)
   * — its case below uses `sort: 'name:asc'` instead. `search` alone already
   * narrows it to a single unique row, so the sort field there is only along
   * for validity, not as a tiebreak.
   */
  listQuery: Record<string, string | number>;
}

const idCache = new Map<string, Promise<string>>();

/** Memoizes `case.idInCompany` per (resource, company) pair — see the `ResourceCase.idInCompany` doc comment above for why this is required, not just an optimisation. */
function idInCompanyCached(testCase: ResourceCase, companyId: string, token: string): Promise<string> {
  const key = `${testCase.resource}:${companyId}`;
  const cached = idCache.get(key);
  if (cached) return cached;
  const promise = testCase.idInCompany(companyId, token);
  idCache.set(key, promise);
  return promise;
}

async function createViaApi(resource: string, companyId: string, token: string, body: Record<string, unknown>): Promise<string> {
  const res = await request(app.server)
    .post(`/api/v1/masters/${resource}`)
    .set('Authorization', `Bearer ${token}`)
    .set('X-Company-Id', companyId)
    .send(body);
  if (res.status !== 201) throw new Error(`POST /masters/${resource} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return (res.body as { id: string }).id;
}

const CASES: ResourceCase[] = [
  {
    resource: 'ledger-groups',
    idInCompany: async (companyId, token) => {
      const id = await findMasterIdByExactName(app, token, companyId, 'ledger-groups', 'Sundry Debtors');
      if (!id) throw new Error('Sundry Debtors ledger group not found — has masters been provisioned?');
      return id;
    },
    // `search` matches against `name` (see masters.ledger-groups.repository.ts) —
    // narrows to the exact system row rather than assuming it sorts within an
    // unbounded page; company A accumulates 40+ same-day rows from other test
    // files under default `name asc`, which pushed this row out of a fixed window.
    listQuery: { status: 'all', search: 'Sundry Debtors', sort: 'createdAt:desc' },
  },
  {
    resource: 'ledgers',
    idInCompany: async (companyId, token) => {
      const id = await findMasterIdByExactName(app, token, companyId, 'ledgers', 'Cash');
      if (!id) throw new Error('Cash ledger not found — has masters been provisioned?');
      return id;
    },
    // `search` matches against `name` (see masters.ledgers.repository.ts).
    listQuery: { status: 'all', search: 'Cash', sort: 'createdAt:desc' },
  },
  {
    resource: 'tax-rates',
    idInCompany: async (companyId, token) => {
      const id = await findMasterIdByExactName(app, token, companyId, 'tax-rates', 'GST 18%');
      if (!id) throw new Error('GST 18% tax rate not found — has masters been provisioned?');
      return id;
    },
    // `search` matches against `name` (see masters.tax-rates.repository.ts).
    // Deliberately "GST 18" without the trailing "%" — the seeded row's real
    // name is "GST 18%", but a literal "%" in a query-string value trips an
    // encoding edge case (observed: a spurious 400), and "%" is itself a SQL
    // LIKE wildcard the repository's ILIKE would otherwise need to escape.
    // "GST 18" is still a unique substring match among the 10 seeded slabs.
    // Sort is deliberately `name:asc`, NOT `createdAt:desc` like every other
    // case below — `tax-rates` is the one resource in this file not sortable
    // by `createdAt` (see `TAX_RATE_SORT` in masters.service.ts, and the
    // per-resource sortable-field table in docs/tickets/T-0301-masters.md);
    // `createdAt:desc` here would correctly 400 as VALIDATION_FAILED. `search`
    // already narrows to the single unique row, so the sort field's only job
    // is to be valid for this resource — it doesn't need to be a tiebreak.
    listQuery: { status: 'all', search: 'GST 18', sort: 'name:asc' },
  },
  {
    resource: 'expense-categories',
    idInCompany: async (companyId, token) => {
      const id = await findMasterIdByExactName(app, token, companyId, 'expense-categories', 'Rent');
      if (!id) throw new Error('Rent expense category not found — has masters been provisioned?');
      return id;
    },
    // `search` matches against `name` (see masters.expense-categories.repository.ts) —
    // narrows to the exact system row for the same reason as ledger-groups above;
    // company A accumulates 30+ same-day "RLS ... Expense Category" rows from
    // masters-t0301-rls.test.ts that sort ahead of "Rent" under default name asc.
    listQuery: { status: 'all', search: 'Rent', sort: 'createdAt:desc' },
  },
  {
    resource: 'parties',
    idInCompany: (companyId, token) => createViaApi('parties', companyId, token, { name: `${TAG} Party`, partyType: 'customer', stateCode: '27' }),
    // `search` matches against `name` (see masters.parties.repository.ts) —
    // TAG is embedded in the fixture's name above.
    listQuery: { status: 'all', search: TAG, sort: 'createdAt:desc' },
  },
  {
    resource: 'items',
    idInCompany: (companyId, token) => createViaApi('items', companyId, token, { name: `${TAG} Item`, unit: 'PCS', hsnCode: '1234' }),
    // `search` matches against `name` (see masters.items.repository.ts).
    listQuery: { status: 'all', search: TAG, sort: 'createdAt:desc' },
  },
  {
    resource: 'bank-accounts',
    // `bank_accounts` is unique on (company_id, account_number, ifsc) — the
    // account number must vary per run (this is a real, never-truncated
    // local dev database; a fixed literal would 409 on the suite's second
    // run), so it's derived from the same run-unique TAG the row's name uses.
    idInCompany: (companyId, token) =>
      createViaApi('bank-accounts', companyId, token, { name: `${TAG} Bank`, accountNumber: accountNumberFor(TAG), ifsc: 'ABCD0123456' }),
    // `search` matches against `name` (see masters.bank-accounts.repository.ts).
    listQuery: { status: 'all', search: TAG, sort: 'createdAt:desc' },
  },
  {
    resource: 'hsn-codes',
    // `hsn_codes` is unique on (company_id, code) regardless of `kind` — a
    // fixed literal code would 409 on the suite's second run against this
    // real, never-truncated local dev database, so it's derived from the
    // run-unique TAG (last 6 digits of its embedded timestamp — a valid HSN
    // length).
    idInCompany: (companyId, token) =>
      createViaApi('hsn-codes', companyId, token, { code: TAG.replace(/\D/g, '').slice(-6), description: `${TAG} HSN` }),
    // `search` matches against `code` OR `description` (see
    // masters.hsn-codes.repository.ts) — the numeric `code` above is derived
    // from TAG's digits alone and won't itself contain the full `xt-…` TAG
    // string, but `description` embeds TAG verbatim, so `search: TAG` still
    // matches via `description ILIKE '%' || TAG || '%'`.
    listQuery: { status: 'all', search: TAG, sort: 'createdAt:desc' },
  },
];

describe('T-0301 — cross-tenant isolation over HTTP, all eight resources', () => {
  it.each(CASES.map((c) => [c.resource, c] as const))('%s: list route never returns company B rows to a company-A caller', async (_r, testCase) => {
    const idInA = await idInCompanyCached(testCase, demo.companyAId, ownerToken);
    const idInB = await idInCompanyCached(testCase, demo.companyBId, ownerToken);

    const res = await request(app.server)
      .get(`/api/v1/masters/${testCase.resource}`)
      .query(testCase.listQuery)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Company-Id', demo.companyAId);
    expect(res.status).toBe(200);
    const ids = (res.body as { data: { id: string }[] }).data.map((r) => r.id);
    expect(ids, `company A's list must include its own row`).toContain(idInA);
    expect(ids, `company A's list must NOT include company B's row`).not.toContain(idInB);
  });

  it.each(CASES.map((c) => [c.resource, c] as const))(
    '%s: GET /:id on company B\'s row, scoped to company A, is 404 (existence not disclosed) — never 403',
    async (_r, testCase) => {
      const idInB = await idInCompanyCached(testCase, demo.companyBId, ownerToken);

      const res = await request(app.server)
        .get(`/api/v1/masters/${testCase.resource}/${idInB}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Company-Id', demo.companyAId);
      expect(res.status).toBe(404);
      expect(res.body?.error?.code).toBe('NOT_FOUND');
    },
  );

  it.each(CASES.map((c) => [c.resource, c] as const))(
    '%s: GET /:id on company A\'s own row, scoped to company A, succeeds (positive control for the 404 above)',
    async (_r, testCase) => {
      const idInA = await idInCompanyCached(testCase, demo.companyAId, ownerToken);

      const res = await request(app.server)
        .get(`/api/v1/masters/${testCase.resource}/${idInA}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('X-Company-Id', demo.companyAId);
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(idInA);
    },
  );
});
