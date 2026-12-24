import type { MakeDraftBillsResponse } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';

/** K2: bills only the supplier reported become drafts, once, and match the GST file when they are posted. */
let app: FastifyInstance;
let admin: Client;
let token: string;
let companyId: string;
let closeAll: () => Promise<void>;
/** June of the financial year the books are in. */
let month: string;
let userId: string;

const call = (method: 'get' | 'post' | 'put' | 'patch', path: string) => request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('X-Company-Id', companyId);

beforeAll(async () => {
  const pg = await import('pg');
  admin = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await admin.connect();
  const { partnerId } = await loadDemoIds(admin);
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  token = await loginAs(app, 'super-admin');
  const res = await request(app.server).post('/api/v1/companies').set('Authorization', `Bearer ${token}`).send({ name: `Draft bills ${Date.now()}`, partnerId, stateCode: '27', gstin: '27AAPFU0939F1ZV' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  companyId = (res.body as { id: string }).id;
  await admin.query(`SELECT set_config('app.scope_type', 'platform', false)`);
  userId = (await admin.query<{ id: string }>('SELECT id FROM users LIMIT 1')).rows[0]!.id;
  const { redisConnection } = await import('../../src/jobs/queues.js');
  const { pool } = await import('../../src/db/client.js');
  closeAll = async () => {
    await app.close();
    redisConnection.disconnect();
    await pool.end();
    await admin.end();
  };
  const settings = await call('get', '/accounting/settings');
  month = `${(settings.body as { booksStartDate: string }).booksStartDate.slice(0, 4)}-06`;

  const { rows } = await admin.query<{ id: string }>(
    `INSERT INTO gst_2b_uploads (company_id, period, source_format, storage_key, file_name, size_bytes, sha256, status, is_active, row_count, uploaded_by)
     VALUES ($1, $2, 'json', 'x', '2b.json', 1, repeat('a', 64), 'ready', true, 5, $3) RETURNING id`,
    [companyId, month, userId],
  );
  // [number, type, supplier, name, taxable, igst, cgst, sgst, reverse charge]
  const lines: Array<[string, string, string, string, number, number, number, number, boolean]> = [
    ['MM/9', 'invoice', '27AAACR5055K1ZO', 'Metal Mart', 2000, 0, 180, 180, false],
    ['MM/10', 'invoice', '27AAACR5055K1ZO', 'Metal Mart', 1000, 0, 60, 60, false],
    ['KA-77', 'invoice', '29AAACR5055K1ZK', 'Metal Mart', 500, 60, 0, 0, false],
    ['MIX-1', 'invoice', '29AAACR5055K1ZK', 'Metal Mart', 1000, 115, 0, 0, false],
    ['CN-1', 'credit_note', '27AAACR5055K1ZO', 'Metal Mart', 100, 0, 9, 9, false],
  ];
  for (const [number, type, gstin, name, taxable, igst, cgst, sgst, rcm] of lines) {
    await admin.query(
      `INSERT INTO gst_2b_rows (company_id, upload_id, row_key, section, doc_type, supplier_gstin, supplier_name, doc_number, doc_number_key, doc_date, place_of_supply, reverse_charge, invoice_value, taxable, igst, cgst, sgst)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,upper(regexp_replace($8, '[^A-Za-z0-9]', '', 'g')),$9,'27',$10,$11,$12,$13,$14,$15)`,
      [companyId, rows[0]!.id, `${gstin}|${type}|${number}`, type === 'invoice' ? 'b2b' : 'cdnr', type, gstin, name, number, `${month}-10`, rcm, taxable + igst + cgst + sgst, taxable, igst, cgst, sgst],
    );
  }
}, 60_000);
afterAll(() => closeAll());

const make = async (body: Record<string, unknown> = {}): Promise<MakeDraftBillsResponse> => {
  const res = await call('post', '/gst/itc-match/draft-bills').send({ period: month, ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as MakeDraftBillsResponse;
};
const KEY = '27AAACR5055K1ZO|invoice|MM/9';

describe('bills only the supplier reported', () => {
  let billId: string;

  it('makes one draft, with the supplier, the value and the tax of the GST file', async () => {
    const res = await make({ rowKeys: [KEY] });
    expect(res).toMatchObject({ created: [{ rowKey: KEY, number: 'MM/9', supplierName: 'Metal Mart', checkRate: false }], skipped: [], newSuppliers: 1, left: 0 });
    billId = res.created[0]!.billId;
    const bill = await call('get', `/purchase/bills/${billId}`);
    expect(bill.body).toMatchObject({ status: 'draft', supplierBillNumber: 'MM/9', date: `${month}-10`, grandTotal: '2360.00' });
    const list = await call('get', `/gst/itc-match?period=${month}&status=portal_only`);
    expect((list.body as { data: Array<{ key: string; draftBillId: string | null }> }).data.find((r) => r.key === KEY)).toMatchObject({ draftBillId: billId });
  });

  it('makes the rest, keeps two branches apart, and never makes one twice', async () => {
    const res = await make();
    expect(res.created.map((c) => [c.number, c.checkRate]).sort()).toEqual([['KA-77', false], ['MIX-1', true], ['MM/10', false]]);
    expect(res).toMatchObject({ skipped: [{ number: 'MM/9', reason: 'already_entered' }], newSuppliers: 1 });
    expect((await admin.query(`SELECT name, gstin FROM parties WHERE company_id = $1 ORDER BY gstin`, [companyId])).rows).toEqual([
      { name: 'Metal Mart', gstin: '27AAACR5055K1ZO' }, { name: 'Metal Mart (29AAACR5055K1ZK)', gstin: '29AAACR5055K1ZK' },
    ]);
    expect((await make()).created).toEqual([]);
    expect(await make({ rowKeys: ['27AAACR5055K1ZO|credit_note|CN-1', 'nothing'] })).toMatchObject({ created: [], skipped: [{ reason: 'not_an_invoice' }, { reason: 'not_waiting' }] });
  });

  it('matches the GST file once a person posts it', async () => {
    const res = await call('post', `/purchase/bills/${billId}/post`).send({ expectedVersion: 1, confirmed: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const list = await call('get', `/gst/itc-match?period=${month}&status=matched`);
    expect((list.body as { data: Array<{ key: string }> }).data.map((r) => r.key)).toEqual([KEY]);
    expect((await make({ rowKeys: [KEY] })).skipped).toMatchObject([{ reason: 'not_waiting' }]);
  });

  it('says so when no GST file is uploaded for the month', async () => {
    expect((await call('post', '/gst/itc-match/draft-bills').send({ period: `${month.slice(0, 4)}-07` })).status).toBeGreaterThanOrEqual(400);
  });
});
