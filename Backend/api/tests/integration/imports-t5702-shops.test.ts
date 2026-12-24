import type { BookImportView } from '@books/shared';
import type { Worker } from 'bullmq';
import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
import { amazonB2b, amazonB2c, flipkart, meesho, MEESHO_GSTIN } from '../fixtures/online-shops/files.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';

/** K15: a shop's monthly files through the real routes, queue and worker reach GSTR-1, GSTR-3B and the books, and an undo takes them back. */
let app: FastifyInstance;
let admin: Client;
let worker: Worker;
let token: string;
let companyId: string;
let closeAll: () => Promise<void>;
/** June of the financial year the books are in. */
let month: string;

const call = (method: 'get' | 'post' | 'put' | 'patch', path: string) => request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('X-Company-Id', companyId);
const one = async <T>(sql: string, params: unknown[] = [companyId]): Promise<T> => (await admin.query(sql, params)).rows[0] as T;

async function settled(id: string): Promise<BookImportView> {
  for (let i = 0; i < 200; i += 1) {
    const { status } = await one<{ status: string }>('SELECT status FROM book_imports WHERE id = $1', [id]);
    if (['ready', 'completed', 'undone', 'failed'].includes(status)) return (await call('get', `/imports/books/${id}`)).body as BookImportView;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the import never settled');
}
async function upload(...files: Array<[string, Buffer]>): Promise<BookImportView> {
  const req = call('post', '/imports/books?purpose=shops');
  for (const [name, data] of files) void req.attach('file', data, name);
  const res = await req;
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  return settled((res.body as BookImportView).id);
}
async function confirm(v: BookImportView, body: Record<string, unknown> = {}): Promise<BookImportView> {
  const res = await call('post', `/imports/books/${v.id}/confirm`).send({ expectedVersion: v.version, ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  return settled(v.id);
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
  const res = await request(app.server).post('/api/v1/companies').set('Authorization', `Bearer ${token}`).send({ name: `Shop test ${Date.now()}`, partnerId, stateCode: '27', gstin: '27AAPFU0939F1ZV' });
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
  month = `${(settings.body as { booksStartDate: string }).booksStartDate.slice(0, 4)}-06`;
}, 60_000);
afterAll(() => closeAll());


const section = async (name: string): Promise<Array<Record<string, unknown>>> => {
  const res = await call('get', `/gst/gstr1/${name}?period=${month}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as { rows: Array<Record<string, unknown>> }).rows;
};
const SHOP_GSTIN = '27AAICA3918J1CT';
let done: BookImportView;
let shop: { id: string; version: number };

describe('a month of Amazon sales', () => {
  it('previews by month, takes the shop’s GSTIN, and enters one sales and one returns entry', async () => {
    const ready = await upload(['MTR_B2C.csv', amazonB2c(month)], ['MTR_B2B.csv', amazonB2b(month)]);
    expect(ready).toMatchObject({ purpose: 'shops', status: 'ready', analysis: { blockers: [], counts: { shop: { create: 5, errors: 0 } }, shop: { recognised: 'amazon', months: [{ month, net: '3999.00' }] } } });
    const rows = await call('get', `/imports/books/${ready.id}/rows?kind=shop&search=BOM7-B`);
    expect(rows.body).toMatchObject({ total: 1, data: [{ title: 'BOM7-B-1', detail: 'invoice', items: [{ gstRate: '18', tax: '360.00' }, { gstRate: '5', tax: '5.00' }] }] });

    const put = await call('put', `/imports/books/${ready.id}/mapping`).send({ expectedVersion: ready.version, mapping: { ...ready.mapping, shop: { platform: 'amazon', name: 'Amazon India', gstin: SHOP_GSTIN } } });
    expect(put.status, JSON.stringify(put.body)).toBe(202);
    done = await confirm(await settled(ready.id));
    expect(done).toMatchObject({ status: 'completed', errorCode: null, result: { shopDocuments: 5, entries: 2, leftOut: 0 } });

    const { rows: vouchers } = await admin.query(
      `SELECT v.voucher_type AS type, v.voucher_date::text AS date, sum(l.debit)::text AS debit, sum(l.credit)::text AS credit FROM vouchers v JOIN voucher_lines l ON l.voucher_id = v.id WHERE v.company_id = $1 GROUP BY v.id ORDER BY v.voucher_type`, [companyId]);
    expect(vouchers).toEqual(expect.arrayContaining([
      { type: 'sales', date: `${month}-07`, debit: '4235.00', credit: '4235.00' }, { type: 'credit_note', date: `${month}-20`, debit: '236.00', credit: '236.00' },
    ]));
  }, 60_000);

  it('fills GSTR-1: consumers by state, the business buyer, item codes, documents issued and the shop table', async () => {
    expect(await section('b2cs')).toMatchObject([{ placeOfSupply: '27', rate: '18', taxable: '500.00', cgst: '45.00' }, { placeOfSupply: '29', taxable: '800.00', igst: '144.00' }]);
    expect(await section('b2b')).toMatchObject([{ number: 'BOM7-B-1', counterpartyGstin: '29AAACR5055K1ZK', viaShop: true, taxable: '2100.00', igst: '365.00' }]);
    expect(await section('docs')).toMatchObject([
      { docType: 'invoice', from: 'BOM7-1', to: 'BOM7-3', total: 3, cancelled: 1, netIssued: 2 }, { docType: 'invoice', from: 'BOM7-B-1', total: 1 }, { docType: 'credit_note', from: 'BOM7-C-1', total: 1 },
    ]);
    expect(await section('eco')).toMatchObject([{ shopName: 'Amazon India', shopGstin: SHOP_GSTIN, taxable: '3400.00', igst: '509.00', cgst: '45.00', sgst: '45.00' }]);
    const summary = (await call('get', `/gst/gstr1?period=${month}`)).body as { totals: unknown; checks: Array<{ code: string }> };
    // The shop table repeats the same sales, so it is not added to the total.
    expect(summary.totals).toMatchObject({ taxable: '3400.00', igst: '509.00', cgst: '45.00', sgst: '45.00' });
    expect(summary.checks.map((c) => c.code)).not.toContain('shop_gstin_missing');

    const file = await call('get', `/gst/gstr1/export?period=${month}&format=json&confirmed=true`).buffer(true).parse((res, cb) => {
      let text = '';
      res.on('data', (c: Buffer) => (text += c.toString()));
      res.on('end', () => cb(null, text));
    });
    expect(file.status).toBe(200);
    expect((JSON.parse(file.body as string) as { supeco: unknown }).supeco).toEqual({ clttx: [{ etin: SHOP_GSTIN, suppval: 3400, igst: 509, cgst: 45, sgst: 45, cess: 0, flag: 'N' }] });
  }, 60_000);

  it('agrees with GSTR-3B and with the books', async () => {
    const res = await call('get', `/gst/gstr3b?period=${month}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as { t31: { a: unknown }; booksCheck: Array<{ line: string; difference: string }> };
    expect(body.t31.a).toMatchObject({ taxable: '3400.00', igst: '509.00', cgst: '45.00', sgst: '45.00' });
    expect(body.booksCheck.filter((r) => r.line === 'output').map((r) => r.difference)).toEqual(['0.00', '0.00', '0.00', '0.00']);
  });

  it('lists the shop, and warns in GSTR-1 when its GSTIN is taken away', async () => {
    const list = await call('get', '/online-sales/shops');
    expect(list.body).toMatchObject({ items: [{ platform: 'amazon', name: 'Amazon India', gstin: SHOP_GSTIN, documents: 4, months: [{ month, sales: '3600.00', returned: '200.00', tax: '599.00' }] }] });
    [shop] = (list.body as { items: Array<{ id: string; version: number }> }).items as [typeof shop];
    expect((await call('patch', `/online-sales/shops/${shop.id}`).send({ expectedVersion: shop.version, gstin: '27AAPFU0939F1ZV' })).status).toBe(400);
    const res = await call('patch', `/online-sales/shops/${shop.id}`).send({ expectedVersion: shop.version, gstin: null });
    expect(res.body).toMatchObject({ gstin: null });
    const checks = ((await call('get', `/gst/readiness?period=${month}`)).body as { checks: Array<{ code: string; sample: unknown[] }> }).checks;
    expect(checks.find((c) => c.code === 'shop_gstin_missing')).toMatchObject({ severity: 'error', sample: [{ kind: 'shop', label: 'Amazon India' }] });
    expect((await call('patch', `/online-sales/shops/${shop.id}`).send({ expectedVersion: shop.version, gstin: SHOP_GSTIN })).status).toBe(409);
  });

  it('brings nothing in twice, and undo leaves no trace', async () => {
    const again = await upload(['MTR_B2C.csv', amazonB2c(month)]);
    expect(again.analysis).toMatchObject({ blockers: ['NOTHING_TO_IMPORT'] });
    const res = await call('post', `/imports/books/${done.id}/undo`).send({ expectedVersion: done.version, reason: 'Wrong month' });
    expect(res.status, JSON.stringify(res.body)).toBe(202);
    expect(await settled(done.id)).toMatchObject({ status: 'undone', errorCode: null });
    for (const s of ['b2cs', 'b2b', 'docs', 'eco', 'hsn']) expect(await section(s), s).toEqual([]);
    expect((await admin.query(`SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1 AND status = 'posted'`, [companyId])).rows[0]).toEqual({ n: 0 });
    const fresh = await upload(['MTR_B2C.csv', amazonB2c(month)]);
    expect(fresh.analysis?.counts.shop?.create).toBe(4);
    expect(await confirm(fresh)).toMatchObject({ status: 'completed', result: { shopDocuments: 4 } });
  }, 60_000);
});

describe('Flipkart and Meesho', () => {
  it('come in beside Amazon, each with its own account and its own row in the shop table', async () => {
    const f = await meesho(month);
    for (const v of [await upload(['flipkart.xlsx', await flipkart(month)]), await upload(['tcs_sales.xlsx', f.sales], ['tcs_sales_return.xlsx', f.returns], ['Tax_invoice_details.xlsx', f.invoices])]) {
      expect(v.analysis?.blockers).toEqual([]);
      expect(await confirm(v)).toMatchObject({ status: 'completed', errorCode: null });
    }
    expect(await section('eco')).toMatchObject([
      { shopName: 'Amazon India' }, { shopName: 'Flipkart', shopGstin: null, taxable: '150.00', igst: '9.00', cgst: '9.00' }, { shopName: 'Meesho', shopGstin: MEESHO_GSTIN, taxable: '200.00', cgst: '5.00', sgst: '5.00' },
    ]);
    const { rows } = await admin.query(`SELECT name FROM parties WHERE company_id = $1 ORDER BY name`, [companyId]);
    expect(rows).toEqual([{ name: 'Amazon India' }, { name: 'Flipkart' }, { name: 'Meesho' }]);
  }, 60_000);

  it('refuses a file of the wrong kind', async () => {
    expect((await call('post', '/imports/books?purpose=shops').attach('file', Buffer.from('PK\u0003\u0004zip'), 'gst.zip')).status).toBeGreaterThanOrEqual(400);
  });
});
