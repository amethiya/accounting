import type { BookImportView } from '@books/shared';
import type { Worker } from 'bullmq';
import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';

/**
 * T-2101/T-2102: a Tally year goes in through the real routes, queue and worker, reaches the books whole, and comes out
 * again with undo. Each run uses a company of its own.
 */
const fixture = (name: string): string => new URL(`../fixtures/imports/${name}`, import.meta.url).pathname;

let app: FastifyInstance;
let admin: Client;
let worker: Worker;
let token: string;
let companyId: string;
let partnerId: string;
let closeAll: () => Promise<void>;

const call = (method: 'get' | 'post' | 'put', path: string) =>
  request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('X-Company-Id', companyId);

/** Waits on the table, not the route: the API allows only so many requests a minute. */
async function settled(id: string): Promise<BookImportView> {
  for (let i = 0; i < 80; i += 1) {
    const { status } = await one<{ status: string }>('SELECT status FROM book_imports WHERE id = $1', [id]);
    if (['ready', 'completed', 'undone', 'failed'].includes(status)) {
      const res = await call('get', `/imports/books/${id}`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return res.body as BookImportView;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the import never settled');
}
async function upload(...files: string[]): Promise<BookImportView> {
  const req = call('post', '/imports/books');
  for (const f of files) void req.attach('file', fixture(f));
  const res = await req;
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  return settled((res.body as BookImportView).id);
}
async function newCompany(): Promise<string> {
  const res = await request(app.server)
    .post('/api/v1/companies')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: `Import test ${Date.now()}`, partnerId, stateCode: '27' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as { id: string }).id;
}
interface TrialBalance {
  synthetic: { openingDifference: unknown };
  totals: Record<string, string>;
  stock: { opening: string; closing: string };
}
async function trialBalance(): Promise<TrialBalance> {
  const res = await call('get', '/accounting/trial-balance?dateFrom=2025-04-01&dateTo=2026-03-31');
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as TrialBalance;
}
const one = async <T>(sql: string, params: unknown[] = [companyId]): Promise<T> => (await admin.query(sql, params)).rows[0] as T;

beforeAll(async () => {
  const pg = await import('pg');
  admin = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await admin.connect();
  partnerId = (await loadDemoIds(admin)).partnerId;
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  token = await loginAs(app, 'super-admin');
  companyId = await newCompany();
  await admin.query(`SELECT set_config('app.scope_type', 'platform', false)`);
  const { startBookImportWorker } = await import('../../src/jobs/workers/book-import.worker.js');
  const { redisConnection } = await import('../../src/jobs/queues.js');
  const { pool } = await import('../../src/db/client.js');
  worker = startBookImportWorker();
  closeAll = async () => {
    await worker.close();
    await app.close();
    redisConnection.disconnect();
    await pool.end();
    await admin.end();
  };
}, 60_000);
afterAll(() => closeAll());

describe('a Tally year', () => {
  let done: BookImportView;

  it('previews without touching the books, refuses the row with a problem, then imports the rest whole', async () => {
    const ready = await upload('tally-masters.xml', 'tally-daybook.xml');
    expect(ready).toMatchObject({ status: 'ready', source: 'tally_xml', analysis: { blockers: [], openingDate: '2025-04-01' } });
    expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1`)).n).toBe(0);

    const errors = await call('get', `/imports/books/${ready.id}/rows?kind=entry&show=errors`);
    expect(errors.body).toMatchObject({ total: 1, data: [{ title: 'Journal 1', issues: [{ code: 'ENTRY_UNBALANCED', params: { difference: '50.00' } }] }] });

    const refused = await call('post', `/imports/books/${ready.id}/confirm`).send({ expectedVersion: ready.version });
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ error: { reason: 'IMPORT_HAS_PROBLEMS' } });

    const ok = await call('post', `/imports/books/${ready.id}/confirm`).send({ expectedVersion: ready.version, leaveOutProblems: true });
    expect(ok.status, JSON.stringify(ok.body)).toBe(202);
    done = await settled(ready.id);
    expect(done).toMatchObject({ status: 'completed', errorCode: null, result: { groups: 2, items: 2, entries: 5, leftOut: 1 } });
  }, 30_000);

  it('leaves books that balance: the trial balance agrees and stock is right', async () => {
    const tb = await trialBalance();
    expect(tb.synthetic.openingDifference).toBeNull();
    expect(tb.totals['closingDr']).toBe(tb.totals['closingCr']);
    expect(tb.stock.opening).toBe('20000.00');
    const asha = await one<{ balance: string }>(
      `SELECT (CASE l.opening_dr_cr WHEN 'dr' THEN l.opening_balance ELSE -l.opening_balance END
               + COALESCE((SELECT sum(vl.debit - vl.credit) FROM voucher_lines vl WHERE vl.ledger_id = l.id AND vl.superseded_at IS NULL), 0))::text AS balance
         FROM ledgers l WHERE l.company_id = $1 AND l.name = 'Asha Stores'`,
    );
    expect(asha.balance).toBe('3540.00');
    const stock = await one<{ qty: string }>(
      `SELECT (i.opening_stock + COALESCE((SELECT sum(CASE direction WHEN 'in' THEN quantity ELSE -quantity END) FROM stock_movements m WHERE m.item_id = i.id AND m.voided_at IS NULL), 0))::float8::text AS qty
         FROM items i WHERE i.company_id = $1 AND i.name = 'Steel Bottle 1L'`,
    );
    expect(stock.qty).toBe('140');
  });

  it('brings nothing in twice', async () => {
    const again = await upload('tally-masters.xml', 'tally-daybook.xml');
    expect(again.analysis?.notices).toContainEqual({ code: 'ALREADY_IMPORTED', params: { count: '5' } });
    expect(again.analysis?.counts.entry.create).toBe(0);
    expect((await call('post', `/imports/books/${again.id}/discard`)).status).toBe(200);
  }, 30_000);

  it('undoes the whole import: entries voided, balances and stock back', async () => {
    const res = await call('post', `/imports/books/${done.id}/undo`).send({ expectedVersion: done.version, reason: 'Wrong year' });
    expect(res.status, JSON.stringify(res.body)).toBe(202);
    const undone = await settled(done.id);
    expect(undone).toMatchObject({ status: 'undone', errorCode: null });
    expect(await one(`SELECT count(*) FILTER (WHERE status = 'posted')::int AS posted, count(*) FILTER (WHERE status = 'voided')::int AS voided FROM vouchers WHERE company_id = $1`)).toEqual({ posted: 0, voided: 5 });
    expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM ledgers WHERE company_id = $1 AND opening_balance <> 0`)).n).toBe(0);
    expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM stock_movements WHERE company_id = $1 AND voided_at IS NULL`)).n).toBe(0);
  }, 30_000);

  it('can be brought in again after an undo', async () => {
    const again = await upload('tally-masters.xml', 'tally-daybook.xml');
    expect(again.analysis?.counts.entry.create).toBe(5);
    await call('post', `/imports/books/${again.id}/confirm`).send({ expectedVersion: again.version, leaveOutProblems: true });
    expect(await settled(again.id)).toMatchObject({ status: 'completed', result: { entries: 5, accounts: 0 } });
  }, 30_000);
});

describe('taking the books out again', () => {
  const download = async (format: string): Promise<Buffer> => {
    const res = await call('get', `/exports/books?format=${format}&from=2025-04-01&to=2026-03-31`).buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on('data', (c: Buffer) => parts.push(c));
      r.on('end', () => done(null, Buffer.concat(parts)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    return res.body as Buffer;
  };

  it.each([
    ['tally_xml', 'books.xml'],
    ['excel', 'books.xlsx'],
  ])('%s: a new company that imports the file has the same trial balance', async (format, name) => {
    const home = companyId;
    const expected = await trialBalance();
    const file = await download(format);
    try {
      companyId = await newCompany();
      const res = await call('post', '/imports/books').attach('file', file, name);
      const ready = await settled((res.body as BookImportView).id);
      expect(ready.analysis?.blockers).toEqual([]);
      expect(ready.analysis?.counts.entry).toMatchObject({ create: 5, errors: 0 });
      await call('post', `/imports/books/${ready.id}/confirm`).send({ expectedVersion: ready.version });
      expect(await settled(ready.id)).toMatchObject({ status: 'completed' });
      const got = await trialBalance();
      expect(got.synthetic.openingDifference).toBeNull();
      expect(got.totals).toEqual(expected.totals);
      expect(got.stock.opening).toBe(expected.stock.opening);
    } finally {
      companyId = home;
    }
  }, 30_000);

  it('refuses an end date before the start', async () => {
    expect((await call('get', '/exports/books?format=excel&from=2025-05-01&to=2025-04-01')).body).toMatchObject({ error: { reason: 'BOOKS_EXPORT_RANGE_INVALID' } });
  });
});

describe('files and access', () => {
  it('refuses a file of another kind, and Tally files mixed with spreadsheets', async () => {
    const pdf = await call('post', '/imports/books').attach('file', Buffer.from('%PDF-1.7'), 'books.xml');
    expect(pdf.body).toMatchObject({ error: { reason: 'IMPORT_FILE_TYPE' } });
    const mixed = await call('post', '/imports/books').attach('file', fixture('tally-daybook.xml')).attach('file', Buffer.from('Name,Group\nCash,Cash\n'), 'a.csv');
    expect(mixed.body).toMatchObject({ error: { reason: 'IMPORT_FILES_MIXED' } });
  });

  it('says so when the file holds no books', async () => {
    const res = await call('post', '/imports/books').attach('file', Buffer.from('<html><body>hello</body></html>'), 'page.xml');
    expect(await settled((res.body as BookImportView).id)).toMatchObject({ status: 'failed', errorCode: 'IMPORT_NOTHING_FOUND' });
  });

  it('answers questions about a spreadsheet and imports it', async () => {
    const res = await call('post', '/imports/books').attach('file', Buffer.from('Account Name,Parent Group,Opening Balance\nTea Stall,Shop Costs,\n'), 'accounts.csv');
    const asked = await settled((res.body as BookImportView).id);
    expect(asked.analysis?.blockers).toEqual(['GROUPS_NEED_MATCHING']);
    const early = await call('post', `/imports/books/${asked.id}/confirm`).send({ expectedVersion: asked.version });
    expect(early.body).toMatchObject({ error: { reason: 'IMPORT_NOT_READY' } });
    const told = await call('put', `/imports/books/${asked.id}/mapping`).send({ expectedVersion: asked.version, mapping: { ...asked.mapping, groups: { 'shop costs': 'indirect_expenses' } } });
    expect(told.status, JSON.stringify(told.body)).toBe(202);
    const ready = await settled(asked.id);
    expect(ready.analysis?.blockers).toEqual([]);
    await call('post', `/imports/books/${ready.id}/confirm`).send({ expectedVersion: ready.version });
    expect(await settled(ready.id)).toMatchObject({ status: 'completed', result: { groups: 1, accounts: 1 } });
  }, 30_000);

  it('is closed to a role that cannot post entries, and to other companies', async () => {
    const mine = await call('get', '/imports/books');
    const id = (mine.body as { data: BookImportView[] }).data[0]!.id;
    const demo = await loadDemoIds(admin);
    const other = await request(app.server).get(`/api/v1/imports/books/${id}`).set('Authorization', `Bearer ${token}`).set('X-Company-Id', demo.companyAId);
    expect(other.status).toBe(404);
    const clerk = await loginAs(app, 'data-entry-operator');
    const refused = await request(app.server)
      .post(`/api/v1/imports/books/${id}/confirm`)
      .set('Authorization', `Bearer ${clerk}`)
      .set('X-Company-Id', demo.companyAId)
      .send({ expectedVersion: 1 });
    expect(refused.status).toBe(403);
  });
});
