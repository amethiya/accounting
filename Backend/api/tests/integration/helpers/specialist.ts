import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';

import { demoEmail, DEMO_PASSWORD } from './live-env.js';
import { readyTestApp } from './test-app.js';

/**
 * A live company of its own for one specialist-feature suite: created through the API, books open from 1 April 2025, and
 * only the switches the suite names turned on. Nothing here touches the demo companies' books.
 */
export interface Reply {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- response bodies are asserted field by field
  body: any;
}
export interface TestCompany {
  id: string;
  get(path: string): Promise<Reply>;
  /** `key` sends the same request again under the same Idempotency-Key. */
  post(path: string, body?: object, key?: string): Promise<Reply>;
  put(path: string, body: object): Promise<Reply>;
  patch(path: string, body: object): Promise<Reply>;
  del(path: string): Promise<Reply>;
  /** A multipart upload: the text fields, then each file under `file`. */
  upload(path: string, fields: Record<string, string>, files: { name: string; content: Buffer }[], method?: 'post' | 'put'): Promise<Reply>;
  /** A file the server makes, such as a PDF: a GET, or a POST when there is a body. `body` is a Buffer. */
  file(path: string, body?: object): Promise<Reply>;
  delete(path: string): Promise<Reply>;
  /** Fails with the server's answer when the status is not a 2xx one. */
  ok(reply: Promise<Reply>): Promise<Reply['body']>;
  /** Signed movement (debit positive) of a ledger over posted entries, by ledger name. */
  balance(ledgerName: string): Promise<string>;
  /** Sum of debits minus credits over every posted line: must always be zero. */
  outOfBalance(): Promise<string>;
  ledgerId(name: string): Promise<string>;
  /** A goods item taxed at 18 %. */
  item(name: string, over?: object): Promise<string>;
  sql<T extends pg.QueryResultRow>(text: string, params?: unknown[]): Promise<T[]>;
}
export interface Harness {
  app: FastifyInstance;
  company(features: string[], stateCode?: string): Promise<TestCompany>;
  /** The same calls as a demo-company user of one role. */
  as(role: string): Promise<Pick<TestCompany, 'get' | 'post' | 'put' | 'patch' | 'del' | 'upload' | 'file'>>;
  /** The same calls inside the accounting firm of one role. */
  asFirm(role: string): Promise<Pick<TestCompany, 'get' | 'post' | 'put' | 'patch' | 'del' | 'upload' | 'file'>>;
  /** The platform's own people, outside every company. */
  platform: Pick<TestCompany, 'get' | 'post' | 'put' | 'patch' | 'del' | 'upload' | 'file'>;
  close(): Promise<void>;
}

export async function startHarness(): Promise<Harness> {
  const admin = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await admin.connect();
  // One suite sends more than the default number of requests a minute from one address.
  process.env['RATE_LIMIT_MAX'] = '100000';
  const { buildApp } = await import('../../../src/app.js');
  const app = await readyTestApp(buildApp());

  async function login(role: string): Promise<string> {
    const res = await request(app.server).post('/api/v1/auth/login').send({ email: demoEmail(role), password: DEMO_PASSWORD });
    if (res.status !== 200) throw new Error(`login as ${role} failed: ${res.status} ${JSON.stringify(res.body)}`);
    return (res.body as { accessToken: string }).accessToken;
  }
  const calls = (token: string, companyId: string | null, firmId: string | null = null) => {
    const send = async (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object, key: string = randomUUID()): Promise<Reply> => {
      const req = request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
      if (companyId) void req.set('X-Company-Id', companyId);
      if (firmId) void req.set('X-Scope', `ca_firm:${firmId}`);
      if (method === 'post') void req.set('Idempotency-Key', key);
      const res = await (method === 'get' || method === 'delete' ? req : req.send(body ?? {}));
      return { status: res.status, body: res.body };
    };
    return {
      get: (path: string) => send('get', path),
      post: (path: string, body?: object, key?: string) => send('post', path, body, key),
      put: (path: string, body: object) => send('put', path, body),
      patch: (path: string, body: object) => send('patch', path, body),
      del: (path: string) => send('delete', path),
      upload: async (path: string, fields: Record<string, string>, files: { name: string; content: Buffer }[], method: 'post' | 'put' = 'post'): Promise<Reply> => {
        const req = request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', randomUUID());
        if (companyId) void req.set('X-Company-Id', companyId);
        for (const [key, value] of Object.entries(fields)) void req.field(key, value);
        for (const f of files) void req.attach('file', f.content, f.name);
        const res = await req;
        return { status: res.status, body: res.body };
      },
      file: async (path: string, body?: object): Promise<Reply> => {
        const req = request(app.server)[body ? 'post' : 'get'](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', randomUUID()).responseType('blob');
        if (companyId) void req.set('X-Company-Id', companyId);
        const res = await (body ? req.send(body) : req);
        return { status: res.status, body: res.body };
      },
      delete: (path: string) => send('delete', path),
    };
  };
  const ok = async (reply: Promise<Reply>): Promise<Reply['body']> => {
    const r = await reply;
    if (r.status < 200 || r.status > 299) throw new Error(`expected success, got ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };

  const token = await login('super-admin');
  return {
    app,
    platform: calls(token, null),
    async company(features, stateCode = '27') {
      const created = await ok(calls(token, null).post('/companies', { name: `Specialist ${Date.now()}-${Math.floor(Math.random() * 1e6)}`, stateCode }));
      const id = created.id as string;
      const api = calls(token, id);
      const sql = async <T extends pg.QueryResultRow>(text: string, params: unknown[] = []) => (await admin.query<T>(text, params)).rows;
      await ok(api.get('/accounting/settings'));
      await sql(`UPDATE accounting_settings SET books_start_date = '2025-04-01' WHERE company_id = $1`, [id]);
      if (stateCode === '27') await sql(`UPDATE companies SET gstin = '27AAPFU0939F1ZV' WHERE id = $1`, [id]);
      const settings = await ok(api.get('/settings'));
      await ok(api.put('/settings/features', { expectedVersion: settings.version, features: features.map((key) => ({ key, enabled: true })) }));
      return {
        id,
        ...api,
        ok,
        sql,
        async balance(name) {
          const [row] = await sql<{ net: string }>(
            `SELECT COALESCE(sum(l.debit - l.credit), 0)::numeric(18,2)::text AS net FROM voucher_lines l
               JOIN vouchers v ON v.id = l.voucher_id AND v.version = l.voucher_version AND v.status = 'posted'
               JOIN ledgers g ON g.id = l.ledger_id WHERE v.company_id = $1 AND g.name = $2`,
            [id, name],
          );
          return row!.net;
        },
        async outOfBalance() {
          const [row] = await sql<{ net: string }>(
            `SELECT COALESCE(sum(l.debit - l.credit), 0)::numeric(18,2)::text AS net FROM voucher_lines l
               JOIN vouchers v ON v.id = l.voucher_id AND v.version = l.voucher_version AND v.status = 'posted' WHERE v.company_id = $1`,
            [id],
          );
          return row!.net;
        },
        async item(name, over = {}) {
          const [rate] = await sql<{ id: string }>(`SELECT id FROM tax_rates WHERE company_id = $1 AND rate = 18 AND status = 'active' LIMIT 1`, [id]);
          return (await ok(api.post('/masters/items', { name, itemType: 'goods', hsnCode: '940330', unit: 'NOS', ...(rate ? { taxRateId: rate.id } : {}), ...over }))).id as string;
        },
        async ledgerId(name) {
          const [row] = await sql<{ id: string }>(`SELECT id FROM ledgers WHERE company_id = $1 AND name = $2`, [id, name]);
          if (!row) throw new Error(`no ledger "${name}"`);
          return row.id;
        },
      };
    },
    async as(role) {
      const roleToken = await login(role);
      const companies = await calls(roleToken, null).get('/companies');
      return calls(roleToken, (companies.body.data?.[0]?.id as string | undefined) ?? null);
    },
    async asFirm(role) {
      const { rows } = await admin.query<{ scope_id: string }>(
        `SELECT a.scope_id FROM user_role_assignments a JOIN users u ON u.id = a.user_id WHERE u.email = $1 AND a.scope_type = 'ca_firm' LIMIT 1`,
        [demoEmail(role)],
      );
      return calls(await login(role), null, rows[0]!.scope_id);
    },
    async close() {
      await app.close();
      await admin.end();
    },
  };
}
