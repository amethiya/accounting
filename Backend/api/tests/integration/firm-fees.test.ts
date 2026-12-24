import { addMonths, type BillFirmFeesResponse, type FirmFeeListResponse, type FirmFeeOptionsResponse, type FirmFeeRow } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/** T-5802 - what a firm charges its clients, and billing a month in one go. Every test builds its own firm. */
process.env['RATE_LIMIT_MAX'] = '100000';
let app: FastifyInstance;
let owner: Client;
let seq = 0;
const run = Date.now().toString(36);
const NOW = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 7);

interface Reply {
  status: number;
  body: { error?: { reason?: string } } & Record<string, unknown>;
}
type Scope = { firm: string } | { company: string };
async function call(token: string, method: 'get' | 'post' | 'put' | 'delete', path: string, scope: Scope, body?: unknown): Promise<Reply> {
  const req = request(app.server)[method](`/api/v1${path}`).set('authorization', `Bearer ${token}`);
  void ('firm' in scope ? req.set('x-scope', `ca_firm:${scope.firm}`) : req.set('x-company-id', scope.company));
  const res = body === undefined ? await req : await req.send(body as object);
  return { status: res.status, body: res.body as Reply['body'] };
}
async function okBody<T>(reply: Promise<Reply>): Promise<T> {
  const r = await reply;
  if (r.status >= 300) throw new Error(`${r.status} ${JSON.stringify(r.body)}`);
  return r.body as T;
}
async function refused(reply: Promise<Reply>, status: number, reason: string): Promise<void> {
  const r = await reply;
  expect({ status: r.status, reason: r.body.error?.reason }, JSON.stringify(r.body)).toEqual({ status, reason });
}

class World {
  firmId = '';
  houseId = '';
  itemId = '';
  clients: string[] = [];
  owner = '';
  manager = '';
  staff = '';
  outsider = '';

  readonly board = (query = '', month = NOW, token = this.owner) => okBody<FirmFeeListResponse>(call(token, 'get', `/practice/fees?month=${month}${query}`, { firm: this.firmId }));
  readonly set = (over: Record<string, unknown> = {}, token = this.owner) =>
    call(token, 'put', '/practice/fees', { firm: this.firmId }, {
      clients: this.clients.map((companyId) => ({ companyId, version: 0 })), amount: '1500', frequency: 'monthly', startMonth: NOW, endMonth: null, description: null, ...over,
    });
  readonly choose = (over: Record<string, unknown> = {}) => call(this.owner, 'put', '/practice/fees/settings', { firm: this.firmId }, { companyId: this.houseId, itemId: this.itemId, version: 0, ...over });
  readonly bill = (over: Record<string, unknown> = {}, token = this.owner) =>
    call(token, 'post', '/firm-fees/invoices', { company: this.houseId }, { firmId: this.firmId, month: NOW, companyIds: this.clients, post: false, ...over });
  readonly row = async (n = 0, month = NOW): Promise<FirmFeeRow> => (await this.board('', month)).data.find((r) => r.company.id === this.clients[n])!;
}

/** A firm with an owner, a manager and staff, its own company with a service, and `count` clients in Maharashtra. */
async function newWorld(count = 2): Promise<World> {
  const w = new World();
  const tag = `fee-${run}-${(seq += 1)}`;
  const ids = await createForeignFixtures(owner, tag);
  w.firmId = ids.foreignCaFirmId;
  const user = async (who: string, roleSlug: string, scopeType: 'ca_firm' | 'company', scopeId: string) => {
    const { email } = await createScopedUser(owner, { tag: `${tag}-${who}`, roleSlug, scopeType, scopeId });
    const res = await request(app.server).post('/api/v1/auth/login').send({ email, password: FIXTURE_PASSWORD });
    if (res.status !== 200) throw new Error(`login ${email}: ${res.status} ${JSON.stringify(res.body)}`);
    return (res.body as { accessToken: string }).accessToken;
  };
  [w.owner, w.manager, w.staff] = (await Promise.all([user('o', 'ca-owner', 'ca_firm', w.firmId), user('m', 'ca-manager', 'ca_firm', w.firmId), user('s', 'ca-staff', 'ca_firm', w.firmId)])) as [string, string, string];
  const company = async (name: string, over: Record<string, unknown> = {}) =>
    (await okBody<{ companyId: string }>(call(w.owner, 'post', `/ca-firms/${w.firmId}/clients`, { firm: w.firmId }, { name: `${name} ${tag}`, stateCode: '27', ...over }))).companyId;
  w.houseId = await company('House', { gstin: '27AAPFU0939F1ZV' });
  w.outsider = await user('h', 'business-owner', 'company', w.houseId);
  for (let i = 0; i < count; i += 1) w.clients.push(await company(`Client ${i}`));
  await owner.query("UPDATE ca_firm_clients SET status = 'ended' WHERE ca_firm_id = $1 AND company_id = $2", [w.firmId, ids.foreignCompanyId]);
  const rate = await owner.query<{ id: string }>("SELECT id FROM tax_rates WHERE company_id = $1 AND status = 'active' AND rate = 18 LIMIT 1", [w.houseId]);
  w.itemId = (await okBody<{ id: string }>(call(w.owner, 'post', '/masters/items', { company: w.houseId }, { name: 'Accounting service', itemType: 'service', unit: 'NOS', taxRateId: rate.rows[0]!.id }))).id;
  return w;
}
const docsOf = async (houseId: string) =>
  (
    await owner.query<{ status: string; number: string | null; taxable: string; total: string; party: string; line: string }>(
      `SELECT d.status::text, d.number, d.taxable_total::text AS taxable, d.grand_total::text AS total, p.name AS party, l.description AS line
         FROM sales_documents d JOIN parties p ON p.id = d.customer_id JOIN sales_document_lines l ON l.document_id = d.id
        WHERE d.company_id = $1 ORDER BY p.name, d.created_at`,
      [houseId],
    )
  ).rows;

beforeAll(async () => {
  const { buildApp } = await import('../../src/app.js');
  app = await readyTestApp(buildApp());
  owner = new Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await owner.connect();
}, 60_000);
afterAll(async () => {
  await owner.end();
  await app.close();
});

describe('setting fees', () => {
  it('gives many clients the same fee at once and counts them', async () => {
    const w = await newWorld(3);
    expect(await w.board()).toMatchObject({ total: 4, settings: null, summary: { noFee: 4, toBill: { count: 0, amount: '0.00' } }, can: { edit: true } });
    expect((await w.choose()).status).toBe(204);
    expect((await w.set({ clients: w.clients.slice(0, 2).map((companyId) => ({ companyId, version: 0 })) })).status).toBe(204);
    const now = await w.board();
    // The firm's own company is not one of its paying clients.
    expect(now).toMatchObject({ total: 3, settings: { company: { id: w.houseId }, usable: true }, summary: { noFee: 1, toBill: { count: 2, amount: '3000.00' } } });
    expect([...now.toBillIds].sort()).toEqual(w.clients.slice(0, 2).sort());
    expect((await w.board('&state=no_fee')).data.map((r) => r.company.id)).toEqual([w.clients[2]]);
    expect((await w.board('&search=client%201')).data.map((r) => r.company.id)).toEqual([w.clients[1]]);
  });

  it('changes and removes a fee, but never over somebody else\'s change', async () => {
    const w = await newWorld(1);
    await okBody(w.set());
    await refused(w.set(), 409, 'FIRM_FEE_VERSION_CONFLICT');
    const again = { clients: [{ companyId: w.clients[0], version: 1 }], amount: '2000.50', description: 'Monthly accounts' };
    await okBody(w.set(again));
    await refused(w.set(again), 409, 'FIRM_FEE_VERSION_CONFLICT');
    expect((await w.row()).fee).toEqual({ amount: '2000.50', frequency: 'monthly', startMonth: NOW, endMonth: null, description: 'Monthly accounts', version: 2 });
    const remove = (version: number) => call(w.owner, 'delete', `/practice/fees/${w.clients[0]}?version=${version}`, { firm: w.firmId });
    await refused(remove(1), 409, 'FIRM_FEE_VERSION_CONFLICT');
    expect((await remove(2)).status).toBe(204);
    expect((await w.row()).state).toBe('no_fee');
    // A new fee can be set afterwards.
    expect((await w.set()).status).toBe(204);
    const log = await owner.query<{ summary: object }>("SELECT summary FROM audit_log WHERE scope_id = $1 AND action LIKE 'firm_fee.%'", [w.firmId]);
    expect(log.rowCount).toBe(4);
    expect(JSON.stringify(log.rows)).not.toMatch(/1500|2000/);
  });

  it('all or none: one wrong client stops the whole save', async () => {
    const [w, other] = await Promise.all([newWorld(1), newWorld(1)]);
    await refused(w.set({ clients: [...w.clients, ...other.clients].map((companyId) => ({ companyId, version: 0 })) }), 422, 'FIRM_FEE_CLIENT_INVALID');
    expect((await w.board()).summary.toBill.count).toBe(0);
    await okBody(w.choose());
    await refused(w.set({ clients: [{ companyId: w.houseId, version: 0 }] }), 422, 'FIRM_FEE_CLIENT_INVALID');
  });

  it('bills from a company of the firm and an active service of it', async () => {
    const [w, other] = await Promise.all([newWorld(1), newWorld(0)]);
    const options = (companyId?: string) => call(w.owner, 'get', `/practice/fees/options${companyId ? `?companyId=${companyId}` : ''}`, { firm: w.firmId });
    expect((await okBody<FirmFeeOptionsResponse>(options())).companies).toHaveLength(2);
    expect((await okBody<FirmFeeOptionsResponse>(options(w.houseId))).services).toEqual([{ id: w.itemId, name: 'Accounting service' }]);
    await refused(options(other.houseId), 422, 'FIRM_FEE_CLIENT_INVALID');
    await refused(w.choose({ companyId: other.houseId, itemId: other.itemId }), 422, 'FIRM_FEE_CLIENT_INVALID');
    await refused(w.choose({ itemId: other.itemId }), 422, 'FIRM_FEE_SERVICE_INVALID');
    await okBody(w.choose());
    await refused(w.choose(), 409, 'FIRM_FEE_VERSION_CONFLICT');
    await owner.query("UPDATE items SET status = 'inactive' WHERE id = $1", [w.itemId]);
    expect((await w.board()).settings?.usable).toBe(false);
    await okBody(w.set());
    await refused(w.bill(), 409, 'FIRM_FEE_SETTINGS_MISSING');
  });

  it('only the firm\'s owner sees or changes fees', async () => {
    const [w, other] = await Promise.all([newWorld(1), newWorld(0)]);
    await okBody(w.choose());
    await okBody(w.set());
    for (const token of [w.manager, w.staff, other.owner, w.outsider]) {
      expect((await call(token, 'get', `/practice/fees?month=${NOW}`, { firm: w.firmId })).status).toBe(403);
      expect((await w.set({}, token)).status).toBe(403);
    }
    // Rights in the billing company alone are not enough, and neither is another firm's.
    await refused(w.bill({}, w.outsider), 409, 'FIRM_FEE_SETTINGS_MISSING');
    await refused(w.bill({ firmId: other.firmId }), 409, 'FIRM_FEE_SETTINGS_MISSING');
    expect(await docsOf(w.houseId)).toEqual([]);
  });
});

describe('billing a month', () => {
  it('makes one draft invoice for each client, once', async () => {
    const w = await newWorld(2);
    await okBody(w.choose());
    await okBody(w.set({ description: 'Books and GST' }));
    expect(await okBody<BillFirmFeesResponse>(w.bill())).toEqual({ created: 2, posted: 0, leftAsDraft: [], notBilled: [] });
    const docs = await docsOf(w.houseId);
    expect(docs).toHaveLength(2);
    expect(docs[0]).toMatchObject({ status: 'draft', number: null, taxable: '1500.00', total: '1770.00', line: expect.stringMatching(new RegExp(`^Books and GST, [A-Z][a-z]+ ${NOW.slice(0, 4)}$`)) });
    const after = await w.board();
    expect(after).toMatchObject({ toBillIds: [], summary: { billed: { count: 2, amount: '3540.00' }, toBill: { count: 0 } } });
    expect(after.data[0]?.invoice).toMatchObject({ status: 'draft', number: null, total: '1770.00', id: expect.any(String) });
    // Pressing again does nothing.
    expect((await okBody<BillFirmFeesResponse>(w.bill())).created).toBe(0);
    expect(await docsOf(w.houseId)).toHaveLength(2);
  });

  it('a discarded invoice can be made again, for the same customer', async () => {
    const w = await newWorld(1);
    await okBody(w.choose());
    await okBody(w.set());
    await okBody(w.bill());
    await owner.query("UPDATE sales_documents SET status = 'discarded', version = version + 1 WHERE company_id = $1", [w.houseId]);
    expect((await w.row()).state).toBe('to_bill');
    // Renamed since, so only the earlier invoice says who the customer is.
    await owner.query("UPDATE companies SET name = name || ' new name' WHERE id = $1", [w.clients[0]]);
    expect((await okBody<BillFirmFeesResponse>(w.bill())).created).toBe(1);
    expect((await owner.query('SELECT 1 FROM parties WHERE company_id = $1', [w.houseId])).rowCount).toBe(1);
  });

  it('two people pressing at once make one invoice', async () => {
    const w = await newWorld(1);
    await okBody(w.choose());
    await okBody(w.set());
    const both = await Promise.all([w.bill(), w.bill()]);
    expect(both.map((r) => r.body['created']).sort(), JSON.stringify(both.map((r) => r.body))).toEqual([0, 1]);
  });

  it('posts at once when asked, and leaves what cannot be posted as a draft', async () => {
    const w = await newWorld(2);
    await okBody(w.choose());
    await okBody(w.set());
    // The second client pays more, and in this company larger invoices need somebody's approval.
    await okBody(w.set({ clients: [{ companyId: w.clients[1], version: 1 }], amount: '90000' }));
    const { roleOptions } = await okBody<{ roleOptions: { id: string; route: string; approveModules: string[] }[] }>(call(w.owner, 'get', '/settings/approval-rules', { company: w.houseId }));
    for (const route of ['practice', 'company']) {
      await okBody(call(w.owner, 'post', '/settings/approval-rules', { company: w.houseId }, { name: `Large ${route}`, route, documentType: 'sales_invoice', minAmount: '50000.00', maxAmount: null, isActive: true, roleIds: [roleOptions.find((r) => r.route === route && r.approveModules.includes('sales'))!.id] }));
    }
    expect(await okBody<BillFirmFeesResponse>(w.bill({ post: true }))).toEqual({ created: 2, posted: 1, leftAsDraft: [expect.stringContaining('Client 1')], notBilled: [] });
    const [first, second] = await docsOf(w.houseId);
    expect(first).toMatchObject({ status: 'posted', number: expect.any(String) });
    expect(second).toMatchObject({ status: 'draft', number: null });
  });

  it('names the clients it could not bill and bills the others', async () => {
    const w = await newWorld(3);
    await owner.query('UPDATE companies SET state_code = NULL WHERE id = $1', [w.clients[0]]);
    const { rows } = await owner.query<{ name: string }>('SELECT name FROM companies WHERE id = $1', [w.clients[1]]);
    await okBody(call(w.owner, 'post', '/masters/parties', { company: w.houseId }, { name: rows[0]!.name, partyType: 'customer', stateCode: '27' }));
    await owner.query("UPDATE parties SET status = 'inactive' WHERE company_id = $1", [w.houseId]);
    await okBody(w.choose());
    await okBody(w.set());
    expect(await okBody<BillFirmFeesResponse>(w.bill())).toMatchObject({
      created: 1,
      notBilled: [{ client: expect.stringContaining('Client 0'), reason: 'state_missing' }, { client: rows[0]!.name, reason: 'customer_inactive' }],
    });
    expect((await w.board()).toBillIds).toEqual(w.clients.slice(0, 2));
  });

  it('bills a quarterly fee once, points out months nobody billed, and not a month ahead', async () => {
    const w = await newWorld(2);
    const start = addMonths(NOW, -4);
    await okBody(w.choose());
    await okBody(w.set({ clients: [{ companyId: w.clients[0], version: 0 }], frequency: 'quarterly', startMonth: start }));
    expect(await w.board()).toMatchObject({ missed: { month: start, count: 1 }, summary: { notDue: 1 } });
    await okBody(w.bill({ month: start }));
    expect((await w.row(0, start)).period).toMatchObject({ from: `${start}-01` });
    expect((await w.row(0, addMonths(start, 1))).state).toBe('not_due');
    expect((await w.board()).missed).toEqual({ month: addMonths(start, 3), count: 1 });
    await refused(w.bill({ month: addMonths(NOW, 1) }), 422, 'FIRM_FEE_MONTH_NOT_STARTED');
  });
});
