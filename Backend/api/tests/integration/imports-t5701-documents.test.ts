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

/** K3: one sheet through the real routes, queue and worker becomes invoices and bills that reach GSTR-1, and an undo takes them back. */
let app: FastifyInstance;
let admin: Client;
let worker: Worker;
let token: string;
let companyId: string;
let closeAll: () => Promise<void>;
/** Days in June of the financial year the books are in. */
let year: string;
const june = (day: number): string => `${String(day).padStart(2, '0')}/06/${year}`;

const call = (method: 'get' | 'post' | 'put', path: string) => request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('X-Company-Id', companyId);
const one = async <T>(sql: string, params: unknown[] = [companyId]): Promise<T> => (await admin.query(sql, params)).rows[0] as T;

async function settled(id: string): Promise<BookImportView> {
  for (let i = 0; i < 200; i += 1) {
    const { status } = await one<{ status: string }>('SELECT status FROM book_imports WHERE id = $1', [id]);
    if (['ready', 'completed', 'undone', 'failed'].includes(status)) return (await call('get', `/imports/books/${id}`)).body as BookImportView;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the import never settled');
}
async function upload(csv: string, name = 'sales.csv'): Promise<BookImportView> {
  const res = await call('post', '/imports/books?purpose=documents').attach('file', Buffer.from(csv.trim()), name);
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  return settled((res.body as BookImportView).id);
}
async function confirm(v: BookImportView, body: Record<string, unknown> = {}): Promise<BookImportView> {
  const res = await call('post', `/imports/books/${v.id}/confirm`).send({ expectedVersion: v.version, ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  return settled(v.id);
}
async function undo(v: BookImportView): Promise<BookImportView> {
  const res = await call('post', `/imports/books/${v.id}/undo`).send({ expectedVersion: v.version, reason: 'Wrong file' });
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  return settled(v.id);
}
interface Gstr1 {
  b2b?: { rows: Array<{ number: string; taxable: string; igst: string }> };
  docs: { rows: Array<{ from: string; to: string; total: number; cancelled: number }> };
}
async function gstr1(): Promise<Gstr1> {
  const [b2b, docs] = await Promise.all(['b2b', 'docs'].map((s) => call('get', `/gst/gstr1/${s}?period=${year}-06`)));
  expect([b2b!.status, docs!.status], JSON.stringify([b2b!.body, docs!.body])).toEqual([200, 200]);
  return { b2b: b2b!.body, docs: docs!.body } as Gstr1;
}

beforeAll(async () => {
  const pg = await import('pg');
  admin = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await admin.connect();
  const { partnerId } = await loadDemoIds(admin);
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  token = await loginAs(app, 'super-admin');
  const res = await request(app.server).post('/api/v1/companies').set('Authorization', `Bearer ${token}`).send({ name: `Sheet test ${Date.now()}`, partnerId, stateCode: '27', gstin: '27AAPFU0939F1ZV' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  companyId = (res.body as { id: string }).id;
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
  const settings = await call('get', '/accounting/settings');
  year = (settings.body as { booksStartDate: string }).booksStartDate.slice(0, 4);
}, 60_000);
afterAll(() => closeAll());

const SHEET = (): string => `
Invoice No,Date,Customer Name,GSTIN,Item Name,HSN,Qty,Rate,GST %,IGST,CGST,SGST,Invoice Value
SI/101,${june(5)},Asha Stores,29AAACR5055K1ZK,Steel Bottle,73239390,10,250,18%,450,,,2950
SI/102,${june(6)},Ravi,,Steel Bottle,73239390,1,250,18%,,22.5,22.5,295
SI/103,${june(6)},Ravi,,Steel Bottle,73239390,1,250,18%,45,,,295`;

describe('sales from a sheet', () => {
  let done: BookImportView;

  it('previews, refuses the wrong tax, then makes real invoices with their own numbers', async () => {
    const ready = await upload(SHEET());
    expect(ready).toMatchObject({ purpose: 'documents', status: 'ready', analysis: { blockers: [], counts: { invoice: { create: 2, errors: 1 } }, documents: { sales: { count: 2, taxable: '2750.00', tax: '495.00' } } } });
    const rows = await call('get', `/imports/books/${ready.id}/rows?kind=invoice`);
    expect(rows.body).toMatchObject({ total: 3, data: [{ title: 'SI/103', issues: [{ code: 'STATE_ASSUMED' }, { code: 'TAX_KIND_DIFFERS' }] }, {}, { title: 'SI/101', items: [{ item: 'Steel Bottle', taxable: '2500.00', tax: '450.00' }] }] });

    done = await confirm(ready, { leaveOutProblems: true });
    expect(done).toMatchObject({ status: 'completed', errorCode: null, result: { invoices: 2, bills: 0, drafts: 0, accounts: 2, items: 1, leftOut: 1 } });
    expect((await admin.query(`SELECT number, status, series_key, series_seq::text AS seq, grand_total::text AS total FROM sales_documents WHERE company_id = $1 ORDER BY number`, [companyId])).rows).toEqual([
      { number: 'SI/101', status: 'posted', series_key: 'import.si/#', seq: '101', total: '2950.00' }, { number: 'SI/102', status: 'posted', series_key: 'import.si/#', seq: '102', total: '295.00' },
    ]);
  }, 60_000);

  it('reaches the GST return and balanced books', async () => {
    const g = await gstr1();
    expect(JSON.stringify(g.b2b)).toContain('SI/101');
    expect(g.docs).toMatchObject({ rows: [{ from: 'SI/101', to: 'SI/102', total: 2, cancelled: 0 }] });
    const sums = await one<{ d: string; c: string }>(`SELECT sum(debit)::text AS d, sum(credit)::text AS c FROM voucher_lines WHERE company_id = $1`);
    expect(sums).toEqual({ d: '3245.00', c: '3245.00' });
  });

  it('brings nothing in twice, and lists only its own kind of import', async () => {
    const again = await upload(SHEET());
    expect(again.analysis?.notices).toContainEqual({ code: 'ALREADY_IMPORTED', params: { count: '2' } });
    expect(again.analysis?.counts.invoice).toMatchObject({ create: 0 });
    expect((await call('post', `/imports/books/${again.id}/discard`)).status).toBe(200);
    expect((await call('get', '/imports/books?purpose=documents')).body).toMatchObject({ total: 1 });
    expect((await call('get', '/imports/books')).body).toMatchObject({ total: 0 });
  }, 60_000);

  it('undo frees the numbers, leaves no trace in the return, and the sheet can come in again', async () => {
    expect(await undo(done)).toMatchObject({ status: 'undone', errorCode: null });
    expect((await gstr1()).docs.rows).toEqual([]);
    const again = await upload(SHEET());
    expect(again.analysis?.counts.invoice?.create).toBe(2);
    done = await confirm(again, { leaveOutProblems: true });
    expect(done).toMatchObject({ status: 'completed', result: { invoices: 2, accounts: 0, items: 0 } });
    expect((await gstr1()).docs.rows).toMatchObject([{ from: 'SI/101', to: 'SI/102', total: 2, cancelled: 0 }]);
  }, 60_000);

  it('moves the app’s own counter past numbers written its way', async () => {
    const fy = `${year.slice(2)}-${String(Number(year.slice(2)) + 1).padStart(2, '0')}`;
    const ready = await upload(`Invoice No,Date,Customer,Total,GST Rate\nINV/${fy}/00007,${june(9)},Ravi,118,18`);
    expect(await confirm(ready)).toMatchObject({ status: 'completed', result: { invoices: 1 } });
    const next = await upload(`Date,Customer,Total,GST Rate\n${june(10)},Ravi,118,18`);
    expect(next.analysis?.notices).toContainEqual({ code: 'APP_GIVES_NUMBERS', params: { count: '1' } });
    await confirm(next);
    const { number } = await one<{ number: string }>(`SELECT number FROM sales_documents WHERE company_id = $1 AND date = '${year}-06-10'`);
    expect(Number(number.split('/').at(-1))).toBe(8);
  }, 60_000);

  it('keeps them as drafts when asked, and undoes drafts too', async () => {
    const ready = await upload(`Invoice No,Date,Customer,Total,GST Rate\nD-1,${june(12)},Ravi,118,18`);
    const made = await confirm(ready, { asDrafts: true });
    expect(made).toMatchObject({ status: 'completed', result: { invoices: 1, drafts: 1 } });
    expect(await one(`SELECT status, number FROM sales_documents WHERE company_id = $1 AND number = 'D-1'`)).toEqual({ status: 'draft', number: 'D-1' });
    await undo(made);
    expect(await one(`SELECT status, withdrawn FROM sales_documents WHERE company_id = $1 AND number = 'D-1'`)).toEqual({ status: 'voided', withdrawn: true });
  }, 60_000);
});

describe('purchases from a sheet', () => {
  it('makes bills under the suppliers’ own numbers, and undoes them', async () => {
    const csv = `Supplier Invoice No,Date,Supplier Name,Supplier GSTIN,Item,HSN,Qty,Rate,Taxable Value,CGST,SGST,Total
MM/9,${june(4)},Metal Mart,27AAACR5055K1ZO,Steel Bottle,73239390,20,100,2000,180,180,2360
11,${june(4)},Village Shop,,Rope,5607,1,50,50,,,50`;
    const ready = await upload(csv, 'purchases.csv');
    expect(ready.analysis).toMatchObject({ blockers: [], counts: { bill: { create: 2, errors: 0 } }, documents: { purchases: { count: 2, taxable: '2050.00', tax: '360.00', total: '2410.00' } } });
    const made = await confirm(ready);
    expect(made).toMatchObject({ status: 'completed', errorCode: null, result: { bills: 2, invoices: 0, drafts: 0 } });
    expect((await admin.query(`SELECT supplier_bill_number AS n, status, grand_total::text AS total, itc_total::text AS itc FROM purchase_documents WHERE company_id = $1 ORDER BY grand_total`, [companyId])).rows).toEqual([
      { n: '11', status: 'posted', total: '50.00', itc: '0.00' }, { n: 'MM/9', status: 'posted', total: '2360.00', itc: '360.00' },
    ]);
    expect((await upload(csv, 'purchases.csv')).analysis?.notices).toContainEqual({ code: 'ALREADY_IMPORTED', params: { count: '2' } });
    expect(await undo(made)).toMatchObject({ status: 'undone' });
    expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM purchase_documents WHERE company_id = $1 AND status = 'posted'`)).n).toBe(0);
  }, 60_000);

  it('refuses Tally files here', async () => {
    const res = await call('post', '/imports/books?purpose=documents').attach('file', Buffer.from('<ENVELOPE/>'), 'x.xml');
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
