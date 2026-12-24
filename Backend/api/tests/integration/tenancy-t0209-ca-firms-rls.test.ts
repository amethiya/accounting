import type { Client, Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDatabaseAt, readMigration, type ScratchDatabase } from './helpers/scratch-database.js';
import { createForeignFixtures, loadDemoIds, type DemoIds, type ForeignFixtures } from './helpers/t0209-fixtures.js';
// See helpers/live-env.ts's doc comment — imported for its side effect of
// pointing src/config/env.ts at the real Postgres, before any dynamic
// import() below reaches it.
import './helpers/live-env.js';
import type { SessionVars } from '../../src/modules/tenancy/tenancy.session.js';

/**
 * T-0209 — connection-level `ca_firms` RLS suite (acquiring a `PoolClient`
 * directly, never over HTTP) plus migration reversibility for `0004` and
 * `0005`.
 *
 * Covers all 4 scope types x {INSERT, UPDATE}, a read-own-row-succeeds case
 * for `ca_firm` scope, and the explicit regression test migration `0005`
 * exists for: a `company`-scope session must be denied both INSERT and
 * UPDATE, even though it has `app.partner_id` set to its own company's
 * owning partner (the exact condition migration `0004`'s looser `WITH
 * CHECK` let slip through — see that migration file's own header comment).
 */

let ownerClient: Client;
let demo: DemoIds;
let foreign: ForeignFixtures;
let pool: Pool;
let setSessionVars: (client: PoolClient, vars: Partial<SessionVars>) => Promise<void>;

beforeAll(async () => {
  const pg = await import('pg');
  ownerClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await ownerClient.connect();
  demo = await loadDemoIds(ownerClient);
  foreign = await createForeignFixtures(ownerClient, 'rls-suite');

  ({ pool } = await import('../../src/db/client.js'));
  ({ setSessionVars } = await import('../../src/modules/tenancy/tenancy.session.js'));
}, 30_000);

afterAll(async () => {
  await ownerClient.end();
  await pool.end();
});

type Scope = { scopeType: 'platform' | 'partner' | 'ca_firm' | 'company'; companyId: string | null; partnerId: string | null; caFirmId: string | null };

async function withScopedClient<T>(scope: Scope, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, { userId: '00000000-0000-0000-0000-0000000000aa', ...scope });
    return await fn(client);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    client.release();
  }
}

const PLATFORM: Scope = { scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null };
const OWNING_PARTNER = (): Scope => ({ scopeType: 'partner', companyId: null, partnerId: demo.partnerId, caFirmId: null });
const OWN_CA_FIRM = (): Scope => ({ scopeType: 'ca_firm', companyId: null, partnerId: null, caFirmId: demo.caFirmId });
const COMPANY_SCOPE = (): Scope => ({ scopeType: 'company', companyId: demo.companyAId, partnerId: demo.partnerId, caFirmId: null });

describe('T-0209 — ca_firms RLS at the connection level (current, post-0005 state)', () => {
  it('platform: INSERT succeeds', async () => {
    await withScopedClient(PLATFORM, async (client) => {
      const res = await client.query(`INSERT INTO ca_firms (name, partner_id) VALUES ('RLS Platform Insert', NULL) RETURNING id`);
      expect(res.rowCount).toBe(1);
    });
  });

  it('platform: UPDATE succeeds', async () => {
    await withScopedClient(PLATFORM, async (client) => {
      const res = await client.query(`UPDATE ca_firms SET name = name WHERE id = $1`, [demo.caFirmId]);
      expect(res.rowCount).toBe(1);
    });
  });

  it('owning partner: INSERT succeeds (own partner_id)', async () => {
    await withScopedClient(OWNING_PARTNER(), async (client) => {
      const res = await client.query(`INSERT INTO ca_firms (name, partner_id) VALUES ('RLS Partner Insert', $1) RETURNING id`, [
        demo.partnerId,
      ]);
      expect(res.rowCount).toBe(1);
    });
  });

  it('owning partner: UPDATE succeeds (own row)', async () => {
    await withScopedClient(OWNING_PARTNER(), async (client) => {
      const res = await client.query(`UPDATE ca_firms SET name = name WHERE id = $1`, [demo.caFirmId]);
      expect(res.rowCount).toBe(1);
    });
  });

  it('ca_firm scope: reads its OWN row', async () => {
    await withScopedClient(OWN_CA_FIRM(), async (client) => {
      const res = await client.query(`SELECT id FROM ca_firms WHERE id = $1`, [demo.caFirmId]);
      expect(res.rowCount).toBe(1);
    });
  });

  it('ca_firm scope: does NOT see another partner\'s firm', async () => {
    await withScopedClient(OWN_CA_FIRM(), async (client) => {
      const res = await client.query(`SELECT id FROM ca_firms WHERE id = $1`, [foreign.foreignCaFirmId]);
      expect(res.rowCount).toBe(0);
    });
  });

  it('ca_firm scope: INSERT is denied', async () => {
    await withScopedClient(OWN_CA_FIRM(), async (client) => {
      await expect(client.query(`INSERT INTO ca_firms (name, partner_id) VALUES ('RLS CA Firm Insert', $1)`, [demo.partnerId])).rejects.toThrow(
        /row-level security/i,
      );
    });
  });

  it('ca_firm scope: UPDATE on its own row is denied (may read itself, may never write itself)', async () => {
    await withScopedClient(OWN_CA_FIRM(), async (client) => {
      await expect(client.query(`UPDATE ca_firms SET name = name WHERE id = $1`, [demo.caFirmId])).rejects.toThrow(
        /row-level security/i,
      );
    });
  });

  it('company scope: INSERT is denied (migration 0005 regression test)', async () => {
    await withScopedClient(COMPANY_SCOPE(), async (client) => {
      // `app.partner_id` IS set (to demo.partnerId) for a company-scope
      // session — this is precisely the condition migration 0004's WITH
      // CHECK failed to exclude (see that migration's header comment) and
      // 0005 fixes with an explicit `app_is_partner_scope()` guard.
      await expect(
        client.query(`INSERT INTO ca_firms (name, partner_id) VALUES ('RLS Company Insert', $1)`, [demo.partnerId]),
      ).rejects.toThrow(/row-level security/i);
    });
  });

  it('company scope: UPDATE is denied (migration 0005 regression test)', async () => {
    await withScopedClient(COMPANY_SCOPE(), async (client) => {
      await expect(client.query(`UPDATE ca_firms SET name = name WHERE id = $1`, [demo.caFirmId])).rejects.toThrow(
        /row-level security/i,
      );
    });
  });
});

describe('T-0209 — migration reversibility (0004, 0005)', () => {
  // On a scratch database that stops at 0005: later migrations build on these policies.
  let scratch: ScratchDatabase;
  let partnerId: string;
  let caFirmId: string;
  let companyId: string;

  beforeAll(async () => {
    scratch = await createDatabaseAt('0005_ca_firm_writecheck_scopetype');
    const insert = async (text: string, values: unknown[]) => (await scratch.owner.query<{ id: string }>(text, values)).rows[0]!.id;
    partnerId = await insert(`INSERT INTO partners (name, slug) VALUES ('Scratch Partner', 'scratch-partner') RETURNING id`, []);
    caFirmId = await insert(`INSERT INTO ca_firms (name, partner_id) VALUES ('Scratch Firm', $1) RETURNING id`, [partnerId]);
    companyId = await insert(`INSERT INTO companies (name, partner_id, ca_firm_id, state_code) VALUES ('Scratch Company', $1, $2, '27') RETURNING id`, [
      partnerId,
      caFirmId,
    ]);
  }, 30_000);

  afterAll(async () => {
    await scratch?.drop();
  });

  /** Runs one statement as the app role in the given scope, and always rolls it back. */
  async function asScope(scopeType: 'ca_firm' | 'company', text: string) {
    const vars =
      scopeType === 'company'
        ? { 'app.scope_type': 'company', 'app.company_id': companyId, 'app.partner_id': partnerId, 'app.ca_firm_id': '' }
        : { 'app.scope_type': 'ca_firm', 'app.company_id': '', 'app.partner_id': '', 'app.ca_firm_id': caFirmId };
    await scratch.app.query('BEGIN');
    try {
      for (const [key, value] of Object.entries(vars)) await scratch.app.query(`SELECT set_config($1, $2, true)`, [key, value]);
      return await scratch.app.query(text, [caFirmId]);
    } finally {
      await scratch.app.query('ROLLBACK');
    }
  }
  const companyWrites = () => asScope('company', `UPDATE ca_firms SET name = name WHERE id = $1`);
  const firmReadsItself = () => asScope('ca_firm', `SELECT id FROM ca_firms WHERE id = $1`);

  it('0005 down: reverting it reproduces the company-scope write regression; reapplying fixes it again', async () => {
    await scratch.owner.query(readMigration('0005_ca_firm_writecheck_scopetype.down.sql'));
    // 0004's looser WITH CHECK (partner_id match alone, no scope_type guard)
    // lets a company session write to its own partner's ca_firms row again.
    expect((await companyWrites()).rowCount).toBe(1);

    await scratch.owner.query(readMigration('0005_ca_firm_writecheck_scopetype.sql'));
    await expect(companyWrites()).rejects.toThrow(/row-level security/i);
  });

  it('0004 down (after 0005 is also reverted): reproduces the CA-Owner-sees-nothing regression (AC 4); reapplying both restores visibility', async () => {
    await scratch.owner.query(readMigration('0005_ca_firm_writecheck_scopetype.down.sql'));
    await scratch.owner.query(readMigration('0004_ca_firm_scope.down.sql'));
    // No `id = app_current_ca_firm()` branch in USING at all, so a firm cannot see even its own row.
    expect((await firmReadsItself()).rowCount).toBe(0);

    await scratch.owner.query(readMigration('0004_ca_firm_scope.sql'));
    await scratch.owner.query(readMigration('0005_ca_firm_writecheck_scopetype.sql'));
    expect((await firmReadsItself()).rowCount).toBe(1);
    await expect(companyWrites()).rejects.toThrow(/row-level security/i);
  });
});
