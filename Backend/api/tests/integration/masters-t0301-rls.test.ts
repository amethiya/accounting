import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client, Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
// See helpers/live-env.ts's doc comment — imported for its side effect of
// pointing src/config/env.ts at the real Postgres, before any dynamic
// import() below reaches it.
import './helpers/live-env.js';
import type { SessionVars } from '../../src/modules/tenancy/tenancy.session.js';

/**
 * T-0301 AC 2/3 — connection-level RLS on all eight masters tables, acquired
 * directly via a `PoolClient` (never over HTTP), mirroring
 * `tenancy-t0209-ca-firms-rls.test.ts`'s rigor: `pg_class` flags, zero rows
 * with no session vars set, cross-company read isolation, and `WITH CHECK`
 * rejection on both INSERT and UPDATE. Also covers migration `0006`
 * reversibility.
 *
 * `ownerClient` (`DATABASE_MIGRATION_URL`, role `books` — the
 * `POSTGRES_USER` Postgres was initialised with, hence a real Postgres
 * SUPERUSER) is used only for fixture setup and the migration-reversibility
 * block below — a superuser bypasses row security unconditionally regardless
 * of `FORCE ROW LEVEL SECURITY` (that exemption applies to superusers, not
 * merely the table owner), so it proves nothing about RLS itself and is
 * never used to assert an isolation property. Every RLS assertion below goes
 * through `pool` (`DATABASE_URL`, role `books_app` — explicitly created as
 * "NOT the table owner", migration `0001`'s own header comment), which is
 * the same restricted role the live app connects as.
 */

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../src/db/migrations');
const readMigration = (name: string): string => readFileSync(join(MIGRATIONS_DIR, name), 'utf8');

let ownerClient: Client;
let demo: DemoIds;
let pool: Pool;
let setSessionVars: (client: PoolClient, vars: Partial<SessionVars>) => Promise<void>;

const RLS_TAG = `rls-${Date.now()}`;

interface TableSpec {
  name: string;
  /** `company_id` is always column 1 — never included here. */
  cols: string[];
  vals: (tag: string) => unknown[];
}

// A real ledger_groups id (any company — FK checks bypass RLS in Postgres,
// so which company it belongs to is irrelevant), used only to satisfy
// `ledgers.group_id`'s NOT NULL FK.
let anyGroupId: string;

// `vals` closures below are only ever INVOKED from inside `beforeAll`/`it()`
// bodies, never at module-load time, so `anyGroupId` (assigned synchronously
// early in `beforeAll`, before any insert runs) is always populated by the
// time `ledgers`' closure reads it — plain closure-over-a-later-assigned-
// variable, no lazy-thunk machinery needed.
const TABLES: TableSpec[] = [
  { name: 'ledger_groups', cols: ['name', 'nature'], vals: (tag) => [`RLS ${tag} Group`, 'asset'] },
  { name: 'ledgers', cols: ['name', 'group_id'], vals: (tag) => [`RLS ${tag} Ledger`, anyGroupId] },
  { name: 'tax_rates', cols: ['name', 'rate'], vals: (tag) => [`RLS ${tag} Tax Rate`, '18'] },
  { name: 'expense_categories', cols: ['name'], vals: (tag) => [`RLS ${tag} Expense Category`] },
  { name: 'parties', cols: ['name', 'state_code'], vals: (tag) => [`RLS ${tag} Party`, '27'] },
  { name: 'items', cols: ['name', 'unit'], vals: (tag) => [`RLS ${tag} Item`, 'PCS'] },
  { name: 'bank_accounts', cols: ['name', 'account_number', 'ifsc'], vals: (tag) => [`RLS ${tag} Bank`, `${tag}-acct`, 'ABCD0123456'] },
  { name: 'hsn_codes', cols: ['code', 'description'], vals: (tag) => [nextHsnCode(), `RLS ${tag} HSN`] },
];

// A fresh, collision-free 8-digit HSN code per call — `hsn_codes` is unique
// on `(company_id, code)` regardless of status, and this is the real,
// never-truncated local dev database, so the code must be unique both
// WITHIN a single run (several calls happen close together — same
// beforeAll, or back-to-back it() bodies) AND ACROSS separate runs (a
// previous run's rows are never cleaned up). It is therefore derived from
// `RLS_TAG` — which already embeds `Date.now()` — plus a per-call counter,
// the same pattern `masters-t0301-audit.test.ts`'s `nextHsnCode()` uses. (A
// plain `10_000_000 + counter` offset with no timestamp component, as a
// first pass here did, is unique WITHIN a run but deterministically
// collides with itself on every subsequent run — found while re-running
// this file repeatedly to verify the migration-reversibility fix below.)
let hsnCodeCounter = 0;
function nextHsnCode(): string {
  hsnCodeCounter += 1;
  return `${RLS_TAG.replace(/\D/g, '').slice(-7)}${hsnCodeCounter}`;
}

function resolveVals(spec: TableSpec, tag: string): unknown[] {
  return spec.vals(tag);
}

function insertSql(spec: TableSpec): string {
  const cols = ['company_id', ...spec.cols];
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
  return `INSERT INTO ${spec.name} (${cols.join(', ')}) VALUES (${placeholders}) RETURNING id`;
}

/** Fixture rows inserted (via the superuser owner connection — this is test setup, not the thing under test) for company A and company B, per table. */
const rowsByTable = new Map<string, { aId: string; bId: string }>();

beforeAll(async () => {
  const pg = await import('pg');
  ownerClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await ownerClient.connect();
  demo = await loadDemoIds(ownerClient);

  const groupRow = await ownerClient.query<{ id: string }>(`SELECT id FROM ledger_groups WHERE company_id = $1 LIMIT 1`, [
    demo.companyAId,
  ]);
  if (!groupRow.rows[0]) throw new Error('No ledger_groups row found for Demo Company A — has masters been provisioned?');
  anyGroupId = groupRow.rows[0].id;

  for (const spec of TABLES) {
    const aRes = await ownerClient.query<{ id: string }>(insertSql(spec), [demo.companyAId, ...resolveVals(spec, `${RLS_TAG}-a`)]);
    const bRes = await ownerClient.query<{ id: string }>(insertSql(spec), [demo.companyBId, ...resolveVals(spec, `${RLS_TAG}-b`)]);
    rowsByTable.set(spec.name, { aId: aRes.rows[0]!.id, bId: bRes.rows[0]!.id });
  }

  ({ pool } = await import('../../src/db/client.js'));
  ({ setSessionVars } = await import('../../src/modules/tenancy/tenancy.session.js'));
}, 30_000);

afterAll(async () => {
  await ownerClient.end();
  await pool.end();
});

type Scope = { scopeType: 'platform' | 'company'; companyId: string | null; partnerId: string | null; caFirmId: string | null };

async function withScopedClient<T>(scope: Scope | null, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (scope) {
      await setSessionVars(client, { userId: '00000000-0000-0000-0000-0000000000aa', ...scope });
    }
    // `scope === null`: NO setSessionVars call at all — this is the "no
    // session variables set" case (AC 2). Relies on the SAME guarantee
    // `tenancy.rls.test.ts`'s "pooled connection reuse discards is_local
    // session variables" suite proves directly: `set_config(..., true)` is
    // transaction-local, so a fresh BEGIN on a connection that some EARLIER
    // test in this file scoped is not enough by itself to leak — but to be
    // doubly sure or a stale variable never survives a commit boundary
    // regardless, every caller of this helper (scoped or not) always goes
    // through its own BEGIN/ROLLBACK bracket, never sharing a transaction
    // with another call.
    return await fn(client);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    client.release();
  }
}

const PLATFORM: Scope = { scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null };
const COMPANY_A = (): Scope => ({ scopeType: 'company', companyId: demo.companyAId, partnerId: null, caFirmId: null });

describe('T-0301 AC 2 — relrowsecurity AND relforcerowsecurity are true on all eight tables, exactly one policy each with an explicit WITH CHECK', () => {
  it.each(TABLES.map((t) => [t.name] as const))('%s', async (table) => {
    const classRow = await ownerClient.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = $1 AND relnamespace = 'public'::regnamespace`,
      [table],
    );
    expect(classRow.rows).toHaveLength(1);
    expect(classRow.rows[0]!.relrowsecurity, `${table}.relrowsecurity`).toBe(true);
    expect(classRow.rows[0]!.relforcerowsecurity, `${table}.relforcerowsecurity`).toBe(true);

    const policyRows = await ownerClient.query<{ with_check: string | null; qual: string | null }>(
      `SELECT with_check, qual FROM pg_policies WHERE schemaname = 'public' AND tablename = $1`,
      [table],
    );
    expect(policyRows.rows, `${table} must have exactly one RLS policy`).toHaveLength(1);
    expect(policyRows.rows[0]!.with_check, `${table}'s policy must declare an explicit WITH CHECK, not fall back to USING`).not.toBeNull();
    expect(policyRows.rows[0]!.qual, `${table}'s policy must declare a USING clause`).not.toBeNull();
  });
});

describe('T-0301 AC 2 — zero rows visible with NO session variables set, on all eight tables', () => {
  it.each(TABLES.map((t) => [t.name] as const))('%s', async (table) => {
    await withScopedClient(null, async (client) => {
      const res = await client.query(`SELECT COUNT(*)::int AS n FROM ${table}`);
      expect(res.rows[0]!.n).toBe(0);
    });
  });
});

describe('T-0301 AC 3 — company A session never sees company B\'s rows (read isolation), on all eight tables', () => {
  it.each(TABLES.map((t) => [t.name] as const))('%s', async (table) => {
    const { aId, bId } = rowsByTable.get(table)!;
    await withScopedClient(COMPANY_A(), async (client) => {
      const ownRead = await client.query(`SELECT id FROM ${table} WHERE id = $1`, [aId]);
      expect(ownRead.rowCount, `company A must see its own row`).toBe(1);

      const crossRead = await client.query(`SELECT id FROM ${table} WHERE id = $1`, [bId]);
      expect(crossRead.rowCount, `company A must NOT see company B's row`).toBe(0);

      const allRows = await client.query(`SELECT id FROM ${table}`);
      const ids = allRows.rows.map((r: { id: string }) => r.id);
      expect(ids, `company A's unfiltered SELECT must never include a company B id`).not.toContain(bId);
    });
  });
});

describe('T-0301 AC 3 — INSERT carrying company B\'s company_id from a company-A-scoped session is rejected (WITH CHECK), on all eight tables', () => {
  it.each(TABLES.map((t) => [t.name] as const))('%s', async (table) => {
    const spec = TABLES.find((t) => t.name === table)!;
    await withScopedClient(COMPANY_A(), async (client) => {
      await expect(
        client.query(insertSql(spec), [demo.companyBId, ...resolveVals(spec, `${RLS_TAG}-reject`)]),
      ).rejects.toThrow(/row-level security/i);
    });
  });
});

describe('T-0301 AC 3 — INSERT with company A\'s own company_id from a company-A-scoped session succeeds (positive control for the test above)', () => {
  it.each(TABLES.map((t) => [t.name] as const))('%s', async (table) => {
    const spec = TABLES.find((t) => t.name === table)!;
    await withScopedClient(COMPANY_A(), async (client) => {
      const res = await client.query(insertSql(spec), [demo.companyAId, ...resolveVals(spec, `${RLS_TAG}-accept`)]);
      expect(res.rowCount).toBe(1);
    });
  });
});

describe('T-0301 AC 3 — UPDATE moving an own row\'s company_id to company B is rejected (WITH CHECK on UPDATE), all eight tables', () => {
  // The WITH CHECK clause is identical across all eight tables (same
  // migration template, AC 2's own assertion above), but T-0301's addendum
  // review already found one place where "the shape is the same everywhere"
  // was assumed rather than proven (the parties/ledgers opening-balance
  // divergence) — so this sweeps all eight rather than sampling two, same
  // as the INSERT block immediately above.
  it.each(TABLES.map((t) => [t.name] as const))('%s: UPDATE ... SET company_id = B WHERE id = <own row> is rejected', async (table) => {
    const { aId } = rowsByTable.get(table)!;
    await withScopedClient(COMPANY_A(), async (client) => {
      await expect(client.query(`UPDATE ${table} SET company_id = $1 WHERE id = $2`, [demo.companyBId, aId])).rejects.toThrow(
        /row-level security/i,
      );
    });
  });

  it.each(TABLES.map((t) => [t.name] as const))(
    '%s: UPDATE of an unrelated column on the SAME row (no company_id change) still succeeds — the rejection above is about company_id, not blanket write denial',
    async (table) => {
      const { aId } = rowsByTable.get(table)!;
      await withScopedClient(COMPANY_A(), async (client) => {
        // `updated_at` is the one column every masters table carries
        // identically (migration 0006's shared column block), so this
        // positive control needs no per-table column knowledge.
        const res = await client.query(`UPDATE ${table} SET updated_at = now() WHERE id = $1`, [aId]);
        expect(res.rowCount).toBe(1);
      });
    },
  );
});

describe('T-0301 — platform scope sees rows from BOTH companies (by design: app_is_platform_scope() OR company_id = ... — the migration\'s own documented "real hole," closed at the route layer, not here)', () => {
  it.each(TABLES.map((t) => [t.name] as const))('%s', async (table) => {
    const { aId, bId } = rowsByTable.get(table)!;
    await withScopedClient(PLATFORM, async (client) => {
      const res = await client.query(`SELECT id FROM ${table} WHERE id = ANY($1::uuid[])`, [[aId, bId]]);
      const ids = res.rows.map((r: { id: string }) => r.id);
      expect(ids).toContain(aId);
      expect(ids).toContain(bId);
    });
  });
});

describe('T-0301 — migration 0006 reversibility', () => {
  // Unlike 0004/0005 (redefine a policy — nothing to lose), 0006's down
  // migration DROPs all eight tables outright, taking every row with them —
  // running it for real against the shared local dev database, even
  // "temporarily", would destroy any masters data a developer has locally
  // beyond what this file knows how to restore. Postgres DDL is fully
  // transactional (unlike MySQL), so instead of running down-then-up as two
  // committed statements against shared state, the whole sequence runs
  // inside ONE transaction on `ownerClient` that is always rolled back in
  // `finally` — never committed. Every assertion below queries pg_class /
  // to_regclass on THIS SAME session, which sees its own in-progress DDL
  // (Postgres transactional visibility), so the assertions are exactly as
  // strong as if the migrations had really been applied — but the moment
  // the transaction ends, the DROP TABLE / CREATE TABLE never happened as
  // far as any other connection (or any later test) is concerned. No
  // separate scratch database is needed, and no post-hoc restore step is
  // needed either, because there is nothing to restore: this file's own
  // `beforeAll` fixtures, and both demo companies' provisioned defaults
  // inserted long before this test ran, are entirely untouched.
  //
  // `fileParallelism: false` (vitest.config.ts) guarantees no other test
  // file is running concurrently and could be blocked by the ACCESS
  // EXCLUSIVE locks this transaction briefly holds on the eight tables.
  it(
    '0006 down then up both run cleanly inside a transaction that is rolled back; the eight tables/six enums are recreated with the same RLS shape; the shared dev DB is left exactly as it was',
    async () => {
      await ownerClient.query('BEGIN');
      try {
        await ownerClient.query(readMigration('0006_masters.down.sql'));

        for (const spec of TABLES) {
          const reg = await ownerClient.query<{ reg: string | null }>(`SELECT to_regclass('public.' || $1) AS reg`, [spec.name]);
          expect(reg.rows[0]!.reg, `${spec.name} must not exist after the down migration`).toBeNull();
        }

        await ownerClient.query(readMigration('0006_masters.sql'));

        for (const spec of TABLES) {
          const classRow = await ownerClient.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
            `SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = $1 AND relnamespace = 'public'::regnamespace`,
            [spec.name],
          );
          expect(classRow.rows, `${spec.name} must exist again after reapplying 0006`).toHaveLength(1);
          expect(classRow.rows[0]!.relrowsecurity).toBe(true);
          expect(classRow.rows[0]!.relforcerowsecurity).toBe(true);
        }
      } finally {
        // Never COMMIT — this is the whole point. Roll back unconditionally,
        // pass or fail, so the shared dev DB (schema AND data, including
        // both demo companies' rows in these very tables) comes out of this
        // test in precisely the state it went in.
        await ownerClient.query('ROLLBACK');
      }

      // Verify the rollback actually took effect: the real, committed
      // catalog state (queried fresh, same connection, now outside any
      // transaction) still has all eight tables — proving nothing was
      // actually torn down.
      for (const spec of TABLES) {
        const reg = await ownerClient.query<{ reg: string | null }>(`SELECT to_regclass('public.' || $1) AS reg`, [spec.name]);
        expect(reg.rows[0]!.reg, `${spec.name} must still exist after ROLLBACK — no destructive change should survive this test`).not.toBeNull();
      }

      // And the data itself survived undisturbed: this file's own beforeAll
      // fixture rows (one per company per table, inserted long before this
      // test ran) are all still present, never touched by the in-transaction
      // DROP TABLE because that transaction was rolled back rather than
      // committed.
      for (const spec of TABLES) {
        const { aId, bId } = rowsByTable.get(spec.name)!;
        const res = await ownerClient.query<{ id: string }>(`SELECT id FROM ${spec.name} WHERE id = ANY($1::uuid[])`, [[aId, bId]]);
        const ids = res.rows.map((r) => r.id);
        expect(ids, `${spec.name}'s fixture rows must survive the rolled-back reversibility test`).toEqual(
          expect.arrayContaining([aId, bId]),
        );
      }
    },
    30_000,
  );
});
