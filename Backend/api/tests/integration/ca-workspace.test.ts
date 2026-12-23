import type { PracticeClientBankAccounts, PracticeClientSummaryResponse, PracticeStatementUploadsResponse } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/files-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-2621 / T-2622 / T-2623 - the client overview, statements for many clients, and exporting a client from the firm's side,
 * against a real database. The suite builds its own firm:
 *   "Alpha" has staff, a late task, a failed statement and two bank accounts; "Beta" has nobody and one account without a
 *   statement; "Gamma" has no GSTIN and no account; "Ended" left the firm; "Foreign" belongs to another firm.
 */

type Who = 'owner' | 'staff' | 'intern' | 'otherOwner' | 'clientOwner';
type Key = 'alpha' | 'beta' | 'gamma' | 'ended' | 'foreign';

let app: FastifyInstance;
let db: Client;
let firmId: string;
let otherFirmId: string;
const tokens = {} as Record<Who, string>;
const ids = {} as Record<Who, string>;
const company = {} as Record<Key, string>;
const account = {} as Record<'alphaMain' | 'alphaOld' | 'beta' | 'foreign', string>;

const get = (who: Who, path: string, scope = `ca_firm:${who === 'otherOwner' ? otherFirmId : firmId}`) =>
  request(app.server).get(`/api/v1/practice/clients${path}`).set('Authorization', `Bearer ${tokens[who]}`).set('X-Scope', scope);
const summary = async (who: Who, query = ''): Promise<PracticeClientSummaryResponse> => {
  const res = await get(who, `/summary${query}`);
  expect(res.status).toBe(200);
  return res.body as PracticeClientSummaryResponse;
};
const names = (r: PracticeClientSummaryResponse) => r.data.map((c) => c.company.name);
const today = async (offset: number): Promise<string> =>
  (await db.query<{ d: string }>(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date + $1::int)::text AS d`, [offset])).rows[0]!.d;

async function bankAccount(companyId: string, name: string, number: string, status = 'active'): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO bank_accounts (company_id, name, account_number, ifsc, status) VALUES ($1, $2, $3, 'HDFC0000001', $4) RETURNING id`,
    [companyId, name, number, status],
  );
  return rows[0]!.id;
}
async function upload(companyId: string, accountId: string, status: string, periodTo: string | null, extra: { warnings?: object[]; file?: string } = {}): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO statement_uploads (company_id, bank_account_id, file_key, original_filename, file_size_bytes, file_sha256, file_type, status, period_to, uploaded_by, warnings)
     VALUES ($1, $2, 'secret/key.pdf', $3, 10, $4, 'pdf', $5, $6, $7, $8) RETURNING id`,
    [companyId, accountId, extra.file ?? 'file.pdf', randomUUID().replaceAll('-', '').repeat(2), status, periodTo, ids.owner, JSON.stringify(extra.warnings ?? [])],
  );
  return rows[0]!.id;
}

beforeAll(async () => {
  const pg = (await import('pg')).default;
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  const own = await createForeignFixtures(db, 'ca-workspace');
  const other = await createForeignFixtures(db, 'ca-workspace-other');
  firmId = own.foreignCaFirmId;
  otherFirmId = other.foreignCaFirmId;

  const emails = {} as Record<Who, string>;
  const people: [Who, string, string][] = [
    ['owner', 'ca-owner', firmId],
    ['staff', 'ca-staff', firmId],
    ['intern', 'article-intern', firmId],
    ['otherOwner', 'ca-owner', otherFirmId],
  ];
  for (const [who, roleSlug, scopeId] of people) {
    const user = await createScopedUser(db, { tag: `ws-${who}`, roleSlug, scopeType: 'ca_firm', scopeId });
    ids[who] = user.userId;
    emails[who] = user.email;
  }

  const engage = async (key: Key, name: string, gstin: string | null, firm: { id: string; partnerId: string }, status = 'active'): Promise<string> => {
    const made = await db.query<{ id: string }>(`INSERT INTO companies (name, partner_id, state_code, gstin) VALUES ($1, $2, '27', $3) RETURNING id`, [name, firm.partnerId, gstin]);
    company[key] = made.rows[0]!.id;
    const e = await db.query<{ id: string }>(`INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id) VALUES ($1, $2, $3) RETURNING id`, [firm.id, company[key], firm.partnerId]);
    if (status !== 'active') await db.query(`UPDATE ca_firm_clients SET status = $2 WHERE id = $1`, [e.rows[0]!.id, status]);
    return e.rows[0]!.id;
  };
  const gstin = () => `27AAAAA${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}A1Z5`;
  const mine = { id: firmId, partnerId: own.foreignPartnerId };
  const alpha = await engage('alpha', 'Alpha Traders', gstin(), mine);
  await engage('beta', 'Beta Stores', gstin(), mine);
  await engage('gamma', 'Gamma Services', null, mine);
  await engage('ended', 'Ended Client', gstin(), mine, 'ended');
  await engage('foreign', 'Foreign Client', gstin(), { id: otherFirmId, partnerId: other.foreignPartnerId });
  for (const who of ['staff', 'intern'] as const) {
    await db.query(`INSERT INTO ca_firm_client_staff (engagement_id, ca_firm_id, company_id, user_id) VALUES ($1, $2, $3, $4)`, [alpha, firmId, company.alpha, ids[who]]);
  }
  const clientUser = await createScopedUser(db, { tag: 'ws-client', roleSlug: 'business-owner', scopeType: 'company', scopeId: company.alpha });
  emails.clientOwner = clientUser.email;

  account.alphaMain = await bankAccount(company.alpha, 'HDFC Current', '50100012341234');
  account.alphaOld = await bankAccount(company.alpha, 'Old Savings', '50100099998888', 'inactive');
  const second = await bankAccount(company.alpha, 'ICICI', '00110022335678');
  account.beta = await bankAccount(company.beta, 'SBI', '30001112223333');
  const endedAccount = await bankAccount(company.ended, 'Gone', '99990000111122');
  account.foreign = await bankAccount(company.foreign, 'Foreign bank', '77770000111122');
  await upload(company.alpha, account.alphaMain, 'parsed', '2026-11-30', { warnings: [{ source: 'engine', code: 'ACCOUNT_NUMBER_MISMATCH', params: {}, message: 'x' }], file: 'alpha-nov.pdf' });
  await upload(company.alpha, second, 'parsed', '2026-09-30');
  await upload(company.alpha, second, 'failed', null);
  await upload(company.alpha, second, 'discarded', '2026-12-31');
  await upload(company.beta, account.beta, 'queued', null);
  await upload(company.ended, endedAccount, 'parsed', '2026-11-30');
  await upload(company.foreign, account.foreign, 'failed', null);

  await db.query(`INSERT INTO firm_tasks (ca_firm_id, seq, company_id, title, priority, due_on, created_by) VALUES ($1, 1, $2, 'Collect bills', 'normal', $3, $4)`, [firmId, company.alpha, await today(-2), ids.owner]);

  const { buildApp } = await import('../../src/app.js');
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

describe('GET /practice/clients/summary', () => {
  it('shows the owner every active client with all its work side by side', async () => {
    const res = await summary('owner', '?sort=name');
    expect(names(res)).toEqual(['Alpha Traders', 'Beta Stores', 'Gamma Services']);
    expect([res.clients, res.visibility]).toEqual([3, 'all']);
    const [alpha, beta, gamma] = res.data;
    expect(alpha!.tasks).toEqual({ open: 1, overdue: 1, nextDueOn: await today(-2) });
    expect(alpha!.requests).toEqual({ open: 0, overdue: 0 });
    expect(alpha!.review).toEqual({ waiting: 0, late: 0 });
    expect(alpha!.staff.map((s) => s.id).sort()).toEqual([ids.intern, ids.staff].sort());
    expect(alpha!.gst?.gstr1.status).toBe('open');
    expect(beta!.staff).toEqual([]);
    expect(gamma!.gst).toBeNull();
    expect(gamma!.yearEnd.status).toBe('no_books');
  });

  it('says how far the bank statements go by the account that lags behind, leaving out discarded files and closed accounts', async () => {
    const [alpha, beta, gamma] = (await summary('owner', '?sort=name')).data;
    expect(alpha!.statements).toEqual({ accounts: 2, accountsWithout: 0, coveredTo: '2026-09-30', reading: 0, attention: 1 });
    expect(beta!.statements).toEqual({ accounts: 1, accountsWithout: 1, coveredTo: null, reading: 1, attention: 0 });
    expect(gamma!.statements).toEqual({ accounts: 0, accountsWithout: 0, coveredTo: null, reading: 0, attention: 0 });
  });

  it('counts an overdue task as needing attention, the same on the home page', async () => {
    const alpha = (await summary('owner')).data.find((c) => c.company.id === company.alpha)!;
    expect(alpha.health).toBe('attention');
    expect(alpha.reasons).toContain('overdue_tasks');
    const home = await request(app.server).get('/api/v1/practice/dashboard').set('Authorization', `Bearer ${tokens.owner}`).set('X-Scope', `ca_firm:${firmId}`);
    expect(home.status).toBe(200);
    const row = (home.body as { clients: { rows: { company: { id: string }; health: string; reasons: string[]; overdueTasks: number }[] } }).clients.rows.find((r) => r.company.id === company.alpha)!;
    expect([row.health, row.reasons, row.overdueTasks]).toEqual([alpha.health, alpha.reasons, 1]);
  });

  it('every filter lists exactly the clients its count says', async () => {
    const { counts } = await summary('owner');
    for (const [show, count] of Object.entries(counts)) {
      const res = await summary('owner', `?show=${show}`);
      expect([show, res.total, res.data.length]).toEqual([show, count, count]);
      expect(res.counts).toEqual(counts);
    }
    expect(names(await summary('owner', '?show=statements_attention'))).toEqual(['Alpha Traders']);
    expect(names(await summary('owner', '?show=no_staff&sort=name'))).toEqual(['Beta Stores', 'Gamma Services']);
  });

  it('searches by name or GSTIN and pages', async () => {
    expect(names(await summary('owner', '?search=beta'))).toEqual(['Beta Stores']);
    const page = await summary('owner', '?sort=name&page=2&pageSize=2');
    expect([names(page), page.total, page.totalPages]).toEqual([['Gamma Services'], 3, 2]);
    expect((await get('owner', '/summary?pageSize=101')).status).toBe(400);
    expect((await get('owner', '/summary?show=nonsense')).status).toBe(400);
  });

  it('shows staff only the clients they are put on, and another firm only its own', async () => {
    const mine = await summary('staff');
    expect([names(mine), mine.clients, mine.visibility]).toEqual([['Alpha Traders'], 1, 'assigned']);
    expect(names(await summary('otherOwner'))).toEqual(['Foreign Client']);
  });
});

describe('statements for many clients', () => {
  it('lists where a file can go, with only the last four digits of an account number', async () => {
    const res = await get('owner', '/bank-accounts');
    const { clients } = res.body as PracticeClientBankAccounts;
    expect(clients.map((c) => [c.name, c.accounts.map((a) => [a.name, a.last4])])).toEqual([
      ['Alpha Traders', [['HDFC Current', '1234'], ['ICICI', '5678']]],
      ['Beta Stores', [['SBI', '3333']]],
      ['Gamma Services', []],
    ]);
    expect(res.text).not.toContain('50100012341234');
    expect(((await get('staff', '/bank-accounts')).body as PracticeClientBankAccounts).clients.map((c) => c.name)).toEqual(['Alpha Traders']);
  });

  it('lists the files of every client newest first, and warns when a file belongs to another account', async () => {
    const res = await get('owner', '/statement-uploads');
    const all = res.body as PracticeStatementUploadsResponse;
    expect(all.total).toBe(4);
    expect(all.data[0]!.company.name).toBe('Beta Stores');
    expect(all.data.filter((u) => u.accountMismatch).map((u) => u.filename)).toEqual(['alpha-nov.pdf']);
    expect(res.text).not.toContain('secret/key.pdf');
    const failed = (await get('owner', '/statement-uploads?show=attention')).body as PracticeStatementUploadsResponse;
    expect(failed.data.map((u) => [u.company.name, u.status])).toEqual([['Alpha Traders', 'failed']]);
    expect(((await get('staff', '/statement-uploads')).body as PracticeStatementUploadsResponse).data.every((u) => u.company.id === company.alpha)).toBe(true);
  });

  const send = (who: Who, companyId: string, accountId: string, content: string) =>
    request(app.server)
      .post('/api/v1/statement/uploads')
      .set('Authorization', `Bearer ${tokens[who]}`)
      .set('X-Company-Id', companyId)
      .field('bankAccountId', accountId)
      .attach('file', Buffer.from(content), { filename: 'nov.csv', contentType: 'text/csv' });

  it("puts a file into a client's books from the firm's side, and it shows up in the firm's list", async () => {
    const sent = await send('staff', company.alpha, account.alphaMain, `Date,Narration,Debit,Credit,Balance\n01-11-2026,UPI ${randomUUID()},10,,90\n`);
    expect(sent.status).toBe(202);
    const { upload: made } = sent.body as { upload: { id: string } };
    const list = (await get('staff', '/statement-uploads?show=reading')).body as PracticeStatementUploadsResponse;
    expect(list.data.map((u) => u.id)).toContain(made.id);
  });

  it("refuses a client the person is not on, another client's account, and a client who left", async () => {
    expect((await send('staff', company.beta, account.beta, 'a,b\n1,2\n')).status).toBe(403);
    expect((await send('owner', company.beta, account.alphaMain, 'a,b\n1,2\n')).status).toBe(404);
    expect((await send('owner', company.ended, account.beta, 'a,b\n1,2\n')).status).toBe(403);
    expect((await send('owner', company.foreign, account.foreign, 'a,b\n1,2\n')).status).toBe(403);
  });
});

describe("exporting a client's books from the firm's side", () => {
  const exportBooks = (who: Who, companyId: string) =>
    request(app.server).get('/api/v1/exports/books?format=excel&from=2026-04-01&to=2026-12-23&masters=true').set('Authorization', `Bearer ${tokens[who]}`).set('X-Company-Id', companyId);

  it("gives the file to someone on the client and writes it in the client's log", async () => {
    // Added the way a firm adds one, so it has its accounts and settings.
    const made = await request(app.server).post(`/api/v1/ca-firms/${firmId}/clients`).set('Authorization', `Bearer ${tokens.owner}`).set('X-Scope', `ca_firm:${firmId}`).send({ name: 'Delta & Sons' });
    expect(made.status).toBe(201);
    const client = made.body as { id: string; companyId: string };
    await db.query(`INSERT INTO ca_firm_client_staff (engagement_id, ca_firm_id, company_id, user_id) VALUES ($1, $2, $3, $4)`, [client.id, firmId, client.companyId, ids.staff]);
    const res = await exportBooks('staff', client.companyId);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('Delta-Sons');
    const log = await db.query<{ action: string }>(`SELECT action FROM audit_log WHERE company_id = $1 AND action ILIKE '%export%'`, [client.companyId]);
    expect(log.rowCount).toBe(1);
  });

  it('refuses an intern, someone not on the client, and another firm', async () => {
    expect((await exportBooks('intern', company.alpha)).status).toBe(403);
    expect((await exportBooks('staff', company.beta)).status).toBe(403);
    expect((await exportBooks('otherOwner', company.alpha)).status).toBe(403);
  });
});

describe('who gets in', () => {
  const paths = ['/summary', '/bank-accounts', '/statement-uploads'];
  it('needs a sign-in and a firm; the client company and other firms are refused', async () => {
    for (const path of paths) {
      expect([path, (await request(app.server).get(`/api/v1/practice/clients${path}`)).status]).toEqual([path, 401]);
      expect([path, (await get('clientOwner', path)).status]).toEqual([path, 403]);
      expect([path, (await get('otherOwner', path, `ca_firm:${firmId}`)).status]).toEqual([path, 403]);
      const asCompany = await request(app.server).get(`/api/v1/practice/clients${path}`).set('Authorization', `Bearer ${tokens.owner}`).set('X-Company-Id', company.alpha);
      expect([path, asCompany.status]).toEqual([path, 403]);
    }
  });

  it('the database lets a firm read these tables only for its active clients, and never write them', async () => {
    const { pool } = await import('../../src/db/client.js');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.user_id', $1, true), set_config('app.scope_type', 'ca_firm', true), set_config('app.ca_firm_id', $2, true)`, [ids.owner, firmId]);
      const seen = await client.query<{ company_id: string }>('SELECT DISTINCT company_id FROM bank_accounts UNION SELECT DISTINCT company_id FROM statement_uploads');
      expect(seen.rows.map((r) => r.company_id).sort()).toEqual([company.alpha, company.beta].sort());
      expect((await client.query(`UPDATE bank_accounts SET name = 'x' WHERE id = $1`, [account.alphaMain])).rowCount).toBe(0);
      expect((await client.query(`UPDATE statement_uploads SET status = 'discarded' WHERE company_id = $1`, [company.alpha])).rowCount).toBe(0);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
