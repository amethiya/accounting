import type { GstAnnualReturnView, PracticeGstAnnualResponse, PracticeGstAnnualRow } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import type { Client, Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-5803 - the yearly GST return tracker against a real database. The suite builds its own firm. Sales are written straight
 * into the books tables, because what matters here is only which side of the limit they fall:
 *   big      over the limit             small    under it
 *   twinA/B  two registrations of one business, over it only together
 *   empty    no sales                   noGstin  not registered
 */

type Who = 'owner' | 'staff' | 'clientOwner' | 'otherOwner';
type Key = 'big' | 'small' | 'twinA' | 'twinB' | 'empty' | 'noGstin';
const FY = 2024;

let app: FastifyInstance;
let db: Client;
let pool: Pool;
let firmId: string;
let otherFirmId: string;
const tokens = {} as Record<Who, string>;
const ids = {} as Record<Who, string>;
const company = {} as Record<Key, string>;

interface Reply<T> {
  status: number;
  body: T;
  reason: string | undefined;
}
const reasonOf = (body: unknown): string | undefined => {
  const e = (body as { error?: { reason?: string } }).error;
  return e?.reason;
};
async function board(who: Who, query = '', fy = FY): Promise<Reply<PracticeGstAnnualResponse>> {
  const scope = `ca_firm:${who === 'otherOwner' ? otherFirmId : firmId}`;
  const res = await request(app.server).get(`/api/v1/practice/gst/annual?fy=${fy}${query}`).set('Authorization', `Bearer ${tokens[who]}`).set('X-Scope', scope);
  return { status: res.status, body: res.body as PracticeGstAnnualResponse, reason: reasonOf(res.body) };
}
async function save(who: Who, key: Key, body: object, fy = FY): Promise<Reply<GstAnnualReturnView>> {
  const res = await request(app.server)
    .put(`/api/v1/gst/annual-returns/${fy}`)
    .set('Authorization', `Bearer ${tokens[who]}`)
    .set('X-Company-Id', company[key])
    .send({ need: 'auto', status: 'not_started', filedOn: null, arn: null, reconciliationFiled: false, note: null, expectedVersion: 0, ...body });
  return { status: res.status, body: res.body as GstAnnualReturnView, reason: reasonOf(res.body) };
}
const rowOf = async (key: Key): Promise<PracticeGstAnnualRow> => (await board('owner')).body.data.find((r) => r.company.id === company[key])!;

/** One posted sale of `amount` rupees inside the year. */
async function sell(companyId: string, amount: string): Promise<void> {
  const group = async (name: string, nature: string, key: string) =>
    (await db.query<{ id: string }>(`INSERT INTO ledger_groups (company_id, name, nature, system_key) VALUES ($1, $2, $3, $4) RETURNING id`, [companyId, name, nature, key])).rows[0]!.id;
  const ledger = async (name: string, groupId: string) =>
    (await db.query<{ id: string }>(`INSERT INTO ledgers (company_id, name, group_id) VALUES ($1, $2, $3) RETURNING id`, [companyId, name, groupId])).rows[0]!.id;
  const top = await group('Sales Accounts', 'income', 'sales_accounts');
  // The sale sits in a group below the built-in one, as a company's own groups do.
  const under = (await db.query<{ id: string }>(`INSERT INTO ledger_groups (company_id, name, nature, parent_id) VALUES ($1, 'Shop sales', 'income', $2) RETURNING id`, [companyId, top])).rows[0]!.id;
  const sales = await ledger('Sales', under);
  const cash = await ledger('Cash', await group('Cash-in-hand', 'asset', 'cash_in_hand'));
  await db.query('BEGIN');
  try {
    await db.query(`SET LOCAL session_replication_role = replica`);
    const fy = await db.query<{ id: string }>(`INSERT INTO financial_years (company_id, label, start_date, end_date) VALUES ($1, '2024-25', '2024-04-01', '2025-03-31') RETURNING id`, [companyId]);
    const voucher = await db.query<{ id: string }>(
      `INSERT INTO vouchers (company_id, voucher_type, status, voucher_date, number, financial_year_id, source_module, created_by, posted_at, posted_by)
       VALUES ($1, 'journal', 'posted', '2024-08-15', 'T/1', $2, 'accounting', $3, now(), $3) RETURNING id`,
      [companyId, fy.rows[0]!.id, ids.owner],
    );
    await db.query(
      `INSERT INTO voucher_lines (company_id, voucher_id, voucher_version, line_no, ledger_id, debit, credit) VALUES ($1, $2, 1, 1, $3, $5, 0), ($1, $2, 1, 2, $4, 0, $5)`,
      [companyId, voucher.rows[0]!.id, cash, sales, amount],
    );
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
}

beforeAll(async () => {
  const pg = (await import('pg')).default;
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  const own = await createForeignFixtures(db, 'gst-annual');
  const other = await createForeignFixtures(db, 'gst-annual-other');
  firmId = own.foreignCaFirmId;
  otherFirmId = other.foreignCaFirmId;
  const emails = {} as Record<Who, string>;
  const person = async (who: Who, roleSlug: string, scopeType: 'ca_firm' | 'company', scopeId: string) => {
    const user = await createScopedUser(db, { tag: `gst-annual-${who}`, roleSlug, scopeType, scopeId });
    ids[who] = user.userId;
    emails[who] = user.email;
  };
  await person('owner', 'ca-owner', 'ca_firm', firmId);
  await person('staff', 'ca-staff', 'ca_firm', firmId);
  await person('otherOwner', 'ca-owner', 'ca_firm', otherFirmId);

  const digits = String(Math.floor(Math.random() * 10_000)).padStart(4, '0');
  const gstins: Record<Key, string | null> = {
    big: `27AAAAB${digits}A1Z5`,
    small: `27AAAAC${digits}A1Z5`,
    twinA: `27AAAAD${digits}A1Z5`,
    twinB: `24AAAAD${digits}A1Z5`,
    empty: `27AAAAE${digits}A1Z5`,
    noGstin: null,
  };
  for (const key of Object.keys(gstins) as Key[]) {
    const made = await db.query<{ id: string }>(`INSERT INTO companies (name, partner_id, state_code, gstin) VALUES ($1, $2, $3, $4) RETURNING id`, [`Annual ${key}`, own.foreignPartnerId, gstins[key]?.slice(0, 2) ?? '27', gstins[key]]);
    company[key] = made.rows[0]!.id;
    const engagement = await db.query<{ id: string }>(`INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id) VALUES ($1, $2, $3) RETURNING id`, [firmId, company[key], own.foreignPartnerId]);
    if (key === 'big') await db.query(`INSERT INTO ca_firm_client_staff (engagement_id, ca_firm_id, company_id, user_id) VALUES ($1, $2, $3, $4)`, [engagement.rows[0]!.id, firmId, company.big, ids.staff]);
  }
  await sell(company.big, '60000000.00');
  await sell(company.small, '20000000.00');
  await sell(company.twinA, '15000000.00');
  await sell(company.twinB, '15000000.00');
  await person('clientOwner', 'business-owner', 'company', company.big);

  const { buildApp } = await import('../../src/app.js');
  ({ pool } = await import('../../src/db/client.js'));
  app = buildApp();
  await readyTestApp(app);
  for (const who of Object.keys(emails) as Who[]) {
    const res = await request(app.server).post('/api/v1/auth/login').send({ email: emails[who], password: FIXTURE_PASSWORD });
    if (res.status !== 200) throw new Error(`login as ${who} failed: ${res.status}`);
    tokens[who] = (res.body as { accessToken: string }).accessToken;
  }
}, 60_000);

afterAll(async () => {
  await app.close();
  await db.end();
});

describe('who needs the yearly return', () => {
  it('is worked out from the sales, adding up registrations of one business', async () => {
    const res = await board('owner');
    expect(res.status).toBe(200);
    expect([res.body.due, res.body.limits]).toEqual(['2025-12-31', { annual: '20000000.00', reconciliation: '50000000.00' }]);
    const seen = Object.fromEntries(res.body.data.map((r) => [r.company.name, [r.need, r.reason, r.reconciliation]]));
    expect(seen).toEqual({
      'Annual big': ['needed', 'sales_over', true],
      'Annual small': ['not_needed', 'sales_under', false], // exactly at the limit is still "up to"
      'Annual twinA': ['needed', 'sales_over', false],
      'Annual twinB': ['needed', 'sales_over', false],
      'Annual empty': ['check', 'no_sales', false],
      'Annual noGstin': ['not_needed', 'no_gstin', false],
    });
    // A figure from a client's books never reaches the firm's board.
    expect(JSON.stringify(res.body)).not.toContain('60000000');
  });

  it('another year has no sales, so every registered client has to be checked', async () => {
    const res = await board('owner', '', 2022);
    expect(res.body.summary).toMatchObject({ clients: 6, check: 5, notNeeded: 1, toFile: 0 });
    expect((await board('owner', '', 2016)).reason).toBe('GST_PERIOD_INVALID');
    expect((await board('owner', '', 2099)).reason).toBe('GST_PERIOD_INVALID');
  });

  it('each tile lists exactly the clients it counts', async () => {
    const { summary } = (await board('owner')).body;
    for (const [filter, key] of [['to_file', 'toFile'], ['overdue', 'overdue'], ['check', 'check'], ['filed', 'filed'], ['not_needed', 'notNeeded']] as const) {
      expect([filter, (await board('owner', `&status=${filter}`)).body.total]).toEqual([filter, summary[key]]);
    }
  });
});

describe('recording it', () => {
  it('someone can decide for a client, and the decision wins over the books', async () => {
    const saved = await save('owner', 'small', { need: 'required', note: 'Also registered in Goa' });
    expect([saved.status, saved.body.version]).toEqual([200, 1]);
    expect(await rowOf('small')).toMatchObject({ need: 'needed', reason: 'chosen', record: { note: 'Also registered in Goa' } });
    const stale = await save('owner', 'small', { need: 'auto' });
    expect([stale.status, stale.reason]).toEqual([409, 'GST_RETURN_VERSION_CONFLICT']);
  });

  it('marks the return as filed, and it stops being late', async () => {
    await db.query(`INSERT INTO gst_return_periods (company_id, return_type, period, status, filed_on, snapshot) VALUES ($1, 'gstr1', '2024-04', 'filed', '2024-05-10', '{}')`, [company.big]);
    const before = await rowOf('big');
    expect(before.returns).toEqual({ filed: 1, total: 24 });
    for (const filedOn of [null, '2025-03-31', '2099-01-01']) expect((await save('owner', 'big', { status: 'filed', filedOn })).reason).toBe('GST_RETURN_FILED_ON_INVALID');
    expect((await save('owner', 'big', { status: 'filed', filedOn: '2025-10-01', arn: 'short' })).reason).toBe('GST_RETURN_ARN_INVALID');
    const done = await save('owner', 'big', { status: 'filed', filedOn: '2025-10-01', arn: 'aa270425123456z', reconciliationFiled: true });
    expect(done.body).toMatchObject({ status: 'filed', arn: 'AA270425123456Z', reconciliationFiled: true, version: 1 });
    expect(await rowOf('big')).toMatchObject({ overdue: false, record: { status: 'filed', filedOn: '2025-10-01' } });
    // Going back clears what belonged to the filing.
    const reopened = await save('owner', 'big', { status: 'in_progress', filedOn: '2025-10-01', arn: 'AA270425123456Z', expectedVersion: 1 });
    expect(reopened.body).toMatchObject({ status: 'in_progress', filedOn: null, arn: null, reconciliationFiled: false });
  });

  it('refuses to mark an unregistered client as filed', async () => {
    expect((await save('owner', 'noGstin', { status: 'filed', filedOn: '2025-10-01' })).reason).toBe('GST_COMPANY_NOT_REGISTERED');
  });
});

describe('who may see and do what', () => {
  it('staff see their own client, may start the work but not mark it as filed', async () => {
    const seen = (await board('staff')).body;
    expect([seen.data.map((r) => r.company.id), seen.can]).toEqual([[company.big], { edit: true, file: false }]);
    const version = (await rowOf('big')).record.version;
    expect((await save('staff', 'big', { status: 'not_started', expectedVersion: version })).status).toBe(200);
    const filing = await save('staff', 'big', { status: 'filed', filedOn: '2025-10-01', expectedVersion: version + 1 });
    expect([filing.status, filing.reason]).toEqual([403, 'RBAC_PERMISSION_MISSING']);
    expect((await save('staff', 'small', { need: 'auto', expectedVersion: 1 })).status).toBe(403);
  });

  it('another firm sees none of it, by the screen or by the database', async () => {
    expect((await board('otherOwner')).body.total).toBe(0);
    expect((await save('otherOwner', 'small', { need: 'auto', expectedVersion: 1 })).status).toBe(403);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.scope_type', 'ca_firm', true), set_config('app.ca_firm_id', $1, true)`, [otherFirmId]);
      expect((await client.query(`SELECT 1 FROM gst_annual_returns WHERE company_id = $1`, [company.small])).rowCount).toBe(0);
      await client.query(`SELECT set_config('app.ca_firm_id', $1, true)`, [firmId]);
      expect((await client.query(`SELECT 1 FROM gst_annual_returns WHERE company_id = $1`, [company.small])).rowCount).toBe(1);
      expect((await client.query(`UPDATE gst_annual_returns SET need = 'auto' WHERE company_id = $1`, [company.small])).rowCount).toBe(0);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('the board needs a firm, not a company', async () => {
    const res = await request(app.server).get(`/api/v1/practice/gst/annual?fy=${FY}`).set('Authorization', `Bearer ${tokens.clientOwner}`).set('X-Company-Id', company.big);
    expect(res.status).toBe(403);
  });
});
