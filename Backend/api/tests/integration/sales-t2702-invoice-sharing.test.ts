import { invoicePaymentCode, invoiceShareLink, invoiceShareView, sharedInvoice } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DEMO_PASSWORD, demoEmail } from './helpers/live-env.js';
import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-2701 / T-2702 against the live demo database: the amount a shared invoice asks for, who may share, and every way a
 * link stops working. Needs Postgres and Redis (see helpers/live-env.ts).
 */

let app: FastifyInstance;
let db: Client;
let companyId: string;
let owner: string;
let original: { upi_id: string | null };

const one = async <T>(sql: string, params: unknown[] = []): Promise<T> => {
  const { rows } = await db.query(sql, params);
  if (!rows[0]) throw new Error(`no row for: ${sql}`);
  return rows[0] as T;
};
const invoice = (where: string): Promise<{ id: string; number: string; grand_total: string }> =>
  one(`SELECT id, number, grand_total::text FROM sales_documents WHERE company_id = $1 AND doc_type = 'sales_invoice' AND ${where} ORDER BY number LIMIT 1`, [companyId]);

async function login(slug: string): Promise<string> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email: demoEmail(slug), password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return (res.body as { accessToken: string }).accessToken;
}

const share = (id: string, token = owner, path = '') =>
  request(app.server).post(`/api/v1/sales/invoices/${id}/share${path}`).set('Authorization', `Bearer ${token}`).set('X-Company-Id', companyId);
const lookup = (token: string) => request(app.server).post('/api/v1/public/shared-invoice/lookup').send({ token });

async function newLink(id: string): Promise<{ id: string; token: string }> {
  const res = await share(id).send({ channel: 'link' });
  expect(res.status).toBe(201);
  const link = invoiceShareLink.parse(res.body);
  return { id: link.id, token: new URL(link.url).hash.replace('#token=', '') };
}

beforeAll(async () => {
  const pg = await import('pg');
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  companyId = (await loadDemoIds(db)).companyAId;
  original = await one('SELECT upi_id FROM company_settings WHERE company_id = $1', [companyId]);
  await db.query(`UPDATE company_settings SET upi_id = 'demo.shop@okbank' WHERE company_id = $1`, [companyId]);
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  owner = await login('business-owner');
}, 30_000);

afterAll(async () => {
  await db.query('DELETE FROM sales_document_shares WHERE company_id = $1', [companyId]);
  await db.query('UPDATE company_settings SET upi_id = $2 WHERE company_id = $1', [companyId, original.upi_id]);
  await app.close();
  await db.end();
});

describe('what the customer sees', () => {
  it('asks for the full total of an unpaid numbered invoice, without signing in', async () => {
    const doc = await invoice(`status = 'draft' AND number IS NOT NULL`);
    const { token } = await newLink(doc.id);
    const res = await lookup(token);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const seen = sharedInvoice.parse(res.body);
    expect(seen).toMatchObject({ number: doc.number, status: 'due', amountDue: doc.grand_total });
    expect(seen.upi?.uri).toContain(`am=${doc.grand_total}&cu=INR`);
  });

  it('takes receipts off, and shows no payment code once nothing is due', async () => {
    const { rows } = await db.query<{ id: string }>(`SELECT id FROM sales_documents WHERE company_id = $1 AND doc_type = 'sales_invoice' AND status = 'posted' ORDER BY number LIMIT 8`, [companyId]);
    const seen = [];
    for (const row of rows) seen.push(sharedInvoice.parse((await lookup((await newLink(row.id)).token)).body));
    const paid = seen.filter((s) => s.status === 'paid');
    const partPaid = seen.filter((s) => s.status === 'due' && s.amountDue !== s.grandTotal);
    expect(paid.length).toBeGreaterThan(0);
    expect(partPaid.length).toBeGreaterThan(0);
    for (const s of paid) expect(s).toMatchObject({ amountDue: '0.00', upi: null });
    for (const s of partPaid) expect(s.upi?.uri).toContain(`am=${s.amountDue}&`);
  });
});

describe('who may share, and what', () => {
  it('starts the form with the wording and creates no link by reading it', async () => {
    const doc = await invoice(`status = 'posted'`);
    const before = await one<{ n: string }>('SELECT count(*) AS n FROM sales_document_shares WHERE document_id = $1', [doc.id]);
    const res = await request(app.server).get(`/api/v1/sales/invoices/${doc.id}/share`).set('Authorization', `Bearer ${owner}`).set('X-Company-Id', companyId);
    expect(res.status).toBe(200);
    expect(invoiceShareView.parse(res.body).suggested.subject).toContain(doc.number);
    expect(await one('SELECT count(*) AS n FROM sales_document_shares WHERE document_id = $1', [doc.id])).toEqual(before);
  });

  it('refuses a cancelled or unnumbered invoice and an invoice of another company', async () => {
    for (const where of [`status = 'voided'`, `status = 'draft' AND number IS NULL`]) {
      const res = await share((await invoice(where)).id).send({ channel: 'link' });
      expect(res.status).toBe(409);
      expect(res.body.error.reason).toBe('SALES_SHARE_NOT_SHAREABLE');
    }
    const foreign = await one<{ id: string }>(`SELECT id FROM sales_documents WHERE company_id <> $1 AND doc_type = 'sales_invoice' LIMIT 1`, [companyId]);
    expect((await share(foreign.id).send({ channel: 'link' })).status).toBe(404);
  });

  it('refuses a user without sales.share', async () => {
    const doc = await invoice(`status = 'posted'`);
    expect((await share(doc.id, await login('auditor')).send({ channel: 'link' })).status).toBe(403);
  });

  it('keeps only the fingerprint of a link', async () => {
    const { id, token } = await newLink((await invoice(`status = 'posted'`)).id);
    const row = await one<Record<string, unknown>>('SELECT * FROM sales_document_shares WHERE id = $1', [id]);
    expect(JSON.stringify(row)).not.toContain(token);
  });
});

describe('when a link stops working', () => {
  const invalid = async (token: string) => {
    const res = await lookup(token);
    expect(res.status).toBe(404);
    expect(res.body.error.reason).toBe('SALES_SHARE_INVALID');
  };

  it('gives one answer for an unknown, an expired and a switched-off link, and holds back its email', async () => {
    const { shouldDeliverShare } = await import('../../src/modules/sales/share/sales.share.public.js');
    const doc = await invoice(`status = 'posted'`);
    await invalid('A'.repeat(43));

    const expired = await newLink(doc.id);
    await db.query(`UPDATE sales_document_shares SET created_at = now() - interval '91 days', expires_at = now() - interval '1 day' WHERE id = $1`, [expired.id]);
    await invalid(expired.token);

    const revoked = await newLink(doc.id);
    expect(await shouldDeliverShare(companyId, revoked.id)).toBe(true);
    const res = await share(doc.id, owner, '/revoke');
    expect(res.status).toBe(200);
    expect(res.body.revoked).toBeGreaterThan(0);
    await invalid(revoked.token);
    expect(await shouldDeliverShare(companyId, revoked.id)).toBe(false);
  });

  it('stops while the company is suspended', async () => {
    const { token } = await newLink((await invoice(`status = 'posted'`)).id);
    try {
      await db.query(`UPDATE companies SET status = 'suspended' WHERE id = $1`, [companyId]);
      await invalid(token);
    } finally {
      await db.query(`UPDATE companies SET status = 'active' WHERE id = $1`, [companyId]);
    }
    expect((await lookup(token)).status).toBe(200);
  });
});

describe('the payment code on the phone', () => {
  const codeOf = async (id: string) => {
    const res = await request(app.server).get(`/api/v1/sales/invoices/${id}/payment-code`).set('Authorization', `Bearer ${owner}`).set('X-Company-Id', companyId);
    expect(res.status).toBe(200);
    return invoicePaymentCode.parse(res.body);
  };

  it('asks for what is due, as a picture', async () => {
    const doc = await invoice(`status = 'draft' AND number IS NOT NULL`);
    const pay = await codeOf(doc.id);
    expect(pay).toMatchObject({ amountDue: doc.grand_total, hasUpiId: true, code: { upiId: 'demo.shop@okbank' } });
    expect(pay.code?.image.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('gives no code before the invoice has a number, or without a UPI ID', async () => {
    expect((await codeOf((await invoice('number IS NULL')).id)).code).toBeNull();
    const doc = await invoice(`status = 'draft' AND number IS NOT NULL`);
    await db.query('UPDATE company_settings SET upi_id = NULL WHERE company_id = $1', [companyId]);
    expect(await codeOf(doc.id)).toMatchObject({ hasUpiId: false, code: null });
    await db.query(`UPDATE company_settings SET upi_id = 'demo.shop@okbank' WHERE company_id = $1`, [companyId]);
  });
});
