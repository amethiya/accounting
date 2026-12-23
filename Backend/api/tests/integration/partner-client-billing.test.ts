import type { BillingInvoiceListResponse, BillingOverview, BillingSettingsView, ClientFeeListResponse, PlanView, SubscriptionDetail, SubscriptionListResponse } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DEMO_PASSWORD, demoEmail } from './helpers/live-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/** M43: a partner sells its own plans to its own clients, and invoices the fee from its own company. */
process.env['RATE_LIMIT_MAX'] = '100000';
let app: FastifyInstance;
let owner: Client;
let finance: string;
let seq = 0;
const run = Date.now().toString(36);

interface Reply {
  status: number;
  body: { error?: { reason?: string; params?: Record<string, unknown> } } & Record<string, unknown>;
}
async function call(token: string, method: 'get' | 'post' | 'put' | 'patch', path: string, body?: unknown, companyId?: string): Promise<Reply> {
  const req = request(app.server)[method](`/api/v1${path}`).set('authorization', `Bearer ${token}`);
  if (companyId) void req.set('x-company-id', companyId);
  const res = body === undefined ? await req : await req.send(body as object);
  return { status: res.status, body: res.body as Reply['body'] };
}
async function okBody<T>(reply: Promise<Reply>): Promise<T> {
  const r = await reply;
  if (r.status >= 300) throw new Error(`${r.status} ${JSON.stringify(r.body)}`);
  return r.body as T;
}
async function refused(reply: Promise<Reply>, status: number, reason: string): Promise<Reply> {
  const r = await reply;
  expect({ status: r.status, reason: r.body.error?.reason }, JSON.stringify(r.body)).toEqual({ status, reason });
  return r;
}
async function login(email: string, password: string): Promise<string> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return (res.body as { accessToken: string }).accessToken;
}

interface World {
  partnerId: string;
  firmId: string;
  partner: string;
  staff: string;
  firmOwner: string;
  clientOwner: string;
  clientId: string;
}
async function newWorld(): Promise<World> {
  const tag = `m43-${run}-${(seq += 1)}`;
  const ids = await createForeignFixtures(owner, tag);
  await owner.query("UPDATE companies SET state_code = '27' WHERE id = $1", [ids.foreignCompanyId]);
  const users = await Promise.all([
    createScopedUser(owner, { tag: `${tag}-p`, roleSlug: 'partner-admin', scopeType: 'partner', scopeId: ids.foreignPartnerId }),
    createScopedUser(owner, { tag: `${tag}-s`, roleSlug: 'partner-staff', scopeType: 'partner', scopeId: ids.foreignPartnerId }),
    createScopedUser(owner, { tag: `${tag}-f`, roleSlug: 'ca-owner', scopeType: 'ca_firm', scopeId: ids.foreignCaFirmId }),
    createScopedUser(owner, { tag: `${tag}-c`, roleSlug: 'business-owner', scopeType: 'company', scopeId: ids.foreignCompanyId }),
  ]);
  const [partner, staff, firmOwner, clientOwner] = (await Promise.all(users.map((u) => login(u.email, FIXTURE_PASSWORD)))) as [string, string, string, string];
  return { partnerId: ids.foreignPartnerId, firmId: ids.foreignCaFirmId, partner, staff, firmOwner, clientOwner, clientId: ids.foreignCompanyId };
}

const planBody = (over: Record<string, unknown> = {}) => ({
  code: `r-${run}-${(seq += 1)}`, name: `Client plan ${seq}`, audience: 'company', billingCycle: 'month', basePrice: '500', pricePerClient: '0', trialDays: 14, isPublic: true, sortOrder: 0,
  features: ['feature.sales', 'feature.posting'], limits: [], ...over,
});
const publish = (token: string, plan: PlanView) => okBody<PlanView>(call(token, 'post', `/admin/plans/${plan.id}/status`, { version: plan.version, status: 'active' }));
const newPlan = async (token: string, over: Record<string, unknown> = {}) => publish(token, await okBody<PlanView>(call(token, 'post', '/admin/plans', planBody(over))));
const giveAll = (token: string, subjectIds: string[], planId: string, start = 'bill_now') => call(token, 'post', '/admin/subscriptions/bulk', { subjectIds, planId, start });
const bills = async (token: string) => (await okBody<BillingInvoiceListResponse>(call(token, 'get', '/admin/billing/invoices'))).data;

beforeAll(async () => {
  const { buildApp } = await import('../../src/app.js');
  app = await readyTestApp(buildApp());
  owner = new Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await owner.connect();
  finance = await login(demoEmail('billing-finance'), DEMO_PASSWORD);
}, 60_000);
afterAll(async () => {
  await owner.end();
  await app.close();
});

describe('a partner as the seller', () => {
  it('sells its own plan to its own client, who sees and settles the bill with the partner', async () => {
    const w = await newWorld();
    const plan = await newPlan(w.partner);
    expect(plan).toMatchObject({ ownerType: 'partner', ownerId: w.partnerId });

    const sub = await okBody<SubscriptionDetail>(call(w.partner, 'post', '/admin/subscriptions', { subjectType: 'company', subjectId: w.clientId, planId: plan.id, start: 'bill_now' }));
    const [bill] = sub.invoices;
    expect(bill).toMatchObject({ total: '500.00', status: 'open', subject: { id: w.clientId } });

    const mine = await okBody<BillingOverview>(call(w.clientOwner, 'get', '/billing/overview', undefined, w.clientId));
    expect(mine.managedByPartner).toContain('Foreign Partner');
    expect(mine.onlinePayment).toBe('off');
    expect(mine.offers.map((o) => o.id)).toEqual([plan.id]);

    const paidOn = bill!.issuedOn;
    await refused(call(w.staff, 'post', `/admin/billing/invoices/${bill!.id}/mark-paid`, { paidOn, reference: 'UTR 1' }), 403, 'RBAC_PERMISSION_MISSING');
    expect(await okBody(call(w.partner, 'post', `/admin/billing/invoices/${bill!.id}/mark-paid`, { paidOn, reference: 'UTR 1' }))).toMatchObject({ status: 'paid' });
  });

  it('keeps every seller to its own plans, customers, bills and numbers', async () => {
    const [a, b] = await Promise.all([newWorld(), newWorld()]);
    const plan = await newPlan(a.partner);
    const sub = await okBody<SubscriptionDetail>(call(a.partner, 'post', '/admin/subscriptions', { subjectType: 'company', subjectId: a.clientId, planId: plan.id, start: 'bill_now' }));

    await refused(call(b.partner, 'get', `/admin/plans/${plan.id}`), 404, 'PLAN_NOT_FOUND');
    await refused(call(b.partner, 'get', `/admin/subscriptions/${sub.id}`), 404, 'SUBSCRIPTION_NOT_FOUND');
    await refused(call(b.partner, 'post', `/admin/billing/invoices/${sub.invoices[0]!.id}/void`, { reason: 'not mine' }), 404, 'BILLING_INVOICE_NOT_FOUND');
    await refused(call(finance, 'post', `/admin/billing/invoices/${sub.invoices[0]!.id}/void`, { reason: 'not ours' }), 404, 'BILLING_INVOICE_NOT_FOUND');
    expect((await okBody<SubscriptionListResponse>(call(b.partner, 'get', '/admin/subscriptions'))).total).toBe(0);

    const own = await newPlan(b.partner);
    await refused(call(b.partner, 'post', '/admin/subscriptions', { subjectType: 'company', subjectId: a.clientId, planId: own.id, start: 'trial' }), 404, 'SUBSCRIPTION_SUBJECT_NOT_FOUND');
    // Each partner's bills start at 1.
    await okBody(giveAll(b.partner, [b.clientId], own.id));
    expect((await bills(b.partner)).map((x) => x.number)).toEqual((await bills(a.partner)).map((x) => x.number));
  });

  it('cannot sell to another partner, to itself, or what it has not bought', async () => {
    const w = await newWorld();
    await refused(call(w.partner, 'post', '/admin/plans', planBody({ audience: 'partner' })), 422, 'PLAN_NOT_AVAILABLE');

    const old = await okBody<PlanView>(call(w.partner, 'post', '/admin/plans', planBody({ features: ['feature.sales', 'feature.gst_working'] })));
    const wholesale = await newPlan(finance, { audience: 'partner', features: ['feature.sales', 'feature.posting'], limits: [{ key: 'limit.users', value: 5 }] });
    await okBody(call(finance, 'post', '/admin/subscriptions', { subjectType: 'partner', subjectId: w.partnerId, planId: wholesale.id, start: 'trial' }));

    const no = await refused(call(w.partner, 'post', '/admin/plans', planBody({ features: ['feature.sales', 'feature.inventory'] })), 422, 'PLAN_FEATURE_NOT_OWNED');
    expect(no.body.error?.params).toEqual({ feature: 'feature.inventory' });
    await refused(call(w.partner, 'post', '/admin/plans', planBody({ limits: [{ key: 'limit.users', value: 6 }] })), 422, 'PLAN_LIMIT_NOT_OWNED');
    await okBody(call(w.partner, 'post', '/admin/plans', planBody({ limits: [{ key: 'limit.users', value: 5 }] })));
    // A plan made before stays editable, but can take on nothing new.
    const { code: _c, audience: _a, status: _s, ...edit } = old;
    await okBody(call(w.partner, 'put', `/admin/plans/${old.id}`, { ...edit, basePrice: '900' }));
  });

  it('gives many clients a plan at once, or none of them', async () => {
    const w = await newWorld();
    const plan = await newPlan(w.partner);
    const { rows } = await owner.query<{ id: string }>("INSERT INTO companies (name, partner_id, state_code) SELECT 'Bulk ' || n || $2, $1, '27' FROM generate_series(1, 25) n RETURNING id", [w.partnerId, run]);
    const ids = rows.map((r) => r.id);
    const waiting = () => okBody<{ items: { id: string }[]; total: number }>(call(w.partner, 'get', '/admin/subscriptions/candidates?subjectType=company&limit=10'));
    expect(await waiting()).toMatchObject({ total: 26 });
    expect((await waiting()).items).toHaveLength(10);

    const other = await newWorld();
    await refused(giveAll(w.partner, [...ids, other.clientId], plan.id), 404, 'SUBSCRIPTION_SUBJECT_NOT_FOUND');
    expect((await waiting()).total).toBe(26);
    expect((await giveAll(w.partner, ids, plan.id)).body).toEqual({ created: 25 });
    expect((await waiting()).total).toBe(1);
    expect(new Set((await bills(w.partner)).map((b) => b.number)).size).toBe(25);
    await refused(giveAll(w.staff, [w.clientId], plan.id), 403, 'RBAC_PERMISSION_MISSING');
  });
});

describe('invoicing the fee from the partner\'s own company', () => {
  async function withHouse() {
    const w = await newWorld();
    const { companyId: houseId } = await okBody<{ companyId: string }>(call(w.firmOwner, 'post', `/ca-firms/${w.firmId}/clients`, { name: `House ${run} ${(seq += 1)}`, stateCode: '27', gstin: '27AAPFU0939F1ZV' }));
    const rate = await owner.query<{ id: string }>("SELECT id FROM tax_rates WHERE company_id = $1 AND status = 'active' ORDER BY name LIMIT 1", [houseId]);
    const item = await okBody<{ id: string }>(
      call(w.firmOwner, 'post', '/masters/items', { name: 'Accounting service', itemType: 'service', unit: 'NOS', taxRateId: rate.rows[0]!.id }, houseId),
    );
    return { ...w, houseId, itemId: item.id };
  }
  const settings = (token: string) => okBody<BillingSettingsView>(call(token, 'get', '/admin/billing/settings'));
  async function setHouse(token: string, houseCompanyId: string | null): Promise<Reply> {
    const { version, onlinePayment: _o, houseCompany: _h, ...rest } = await settings(token);
    return call(token, 'put', '/admin/billing/settings', { ...rest, version, houseCompanyId });
  }
  const fees = (token: string, companyId: string, status = 'waiting') => okBody<ClientFeeListResponse>(call(token, 'get', `/billing/client-fees?status=${status}`, undefined, companyId));
  const invoice = (token: string, companyId: string, billIds: string[], itemId: string) => call(token, 'post', '/billing/client-fees/invoices', { billIds, itemId }, companyId);

  it('makes one draft sales invoice per bill, in the books of the chosen company only', async () => {
    const w = await withHouse();
    expect(await fees(w.firmOwner, w.houseId)).toMatchObject({ isHouseCompany: false, total: 0 });
    expect((await setHouse(w.partner, w.houseId)).status).toBe(200);
    expect((await settings(w.partner)).houseCompany).toMatchObject({ id: w.houseId });

    const plan = await newPlan(w.partner);
    await refused(giveAll(w.partner, [w.houseId], plan.id), 404, 'SUBSCRIPTION_SUBJECT_NOT_FOUND');
    await okBody(giveAll(w.partner, [w.clientId], plan.id));
    const [fee] = (await fees(w.firmOwner, w.houseId)).data;
    expect(fee).toMatchObject({ subtotal: '500.00', billStatus: 'open', invoice: null });

    // The client company itself, and somebody else's company, see nothing.
    expect(await fees(w.clientOwner, w.clientId)).toMatchObject({ isHouseCompany: false, total: 0 });
    await refused(invoice(w.clientOwner, w.clientId, [fee!.billId], w.itemId), 404, 'BILLING_INVOICE_NOT_FOUND');
    expect((await call(w.partner, 'get', '/billing/client-fees', undefined, w.houseId)).status).toBe(403);

    expect((await okBody<{ created: number }>(invoice(w.firmOwner, w.houseId, [fee!.billId], w.itemId))).created).toBe(1);
    await refused(invoice(w.firmOwner, w.houseId, [fee!.billId], w.itemId), 409, 'BILLING_FEE_ALREADY_INVOICED');
    expect((await fees(w.firmOwner, w.houseId)).total).toBe(0);
    const [done] = (await fees(w.firmOwner, w.houseId, 'invoiced')).data;
    expect(done?.invoice).toMatchObject({ status: 'draft', number: null });

    const doc = await owner.query<{ customer_reference: string; taxable: string; name: string }>(
      'SELECT d.customer_reference, d.taxable_total::text AS taxable, p.name FROM sales_documents d JOIN parties p ON p.id = d.customer_id WHERE d.id = $1 AND d.company_id = $2',
      [done!.invoice!.id, w.houseId],
    );
    expect(doc.rows).toEqual([{ customer_reference: fee!.billNumber, taxable: '500.00', name: fee!.clientName }]);

    // Throwing the draft away lets the bill be invoiced again, for the same customer.
    await owner.query("UPDATE sales_documents SET status = 'discarded', version = version + 1 WHERE id = $1", [done!.invoice!.id]);
    expect((await fees(w.firmOwner, w.houseId)).total).toBe(1);
    await okBody(invoice(w.firmOwner, w.houseId, [fee!.billId], w.itemId));
    expect((await owner.query('SELECT 1 FROM parties WHERE company_id = $1 AND name = $2', [w.houseId, fee!.clientName])).rowCount).toBe(1);
  });

  it('two people asking at once make one invoice', async () => {
    const w = await withHouse();
    await setHouse(w.partner, w.houseId);
    await okBody(giveAll(w.partner, [w.clientId], (await newPlan(w.partner)).id));
    const [fee] = (await fees(w.firmOwner, w.houseId)).data;
    const both = await Promise.all([1, 2].map(() => invoice(w.firmOwner, w.houseId, [fee!.billId], w.itemId)));
    expect(both.map((r) => r.status).sort(), JSON.stringify(both.map((r) => r.body))).toEqual([201, 409]);
  });

  it('accepts only the partner\'s own company, and names a client without a state', async () => {
    const [w, other] = await Promise.all([withHouse(), newWorld()]);
    expect((await setHouse(w.partner, other.clientId)).body.error?.reason).toBe('BILLING_HOUSE_COMPANY_INVALID');
    expect((await setHouse(finance, w.houseId)).body.error?.reason).toBe('BILLING_HOUSE_COMPANY_INVALID');
    await setHouse(w.partner, w.houseId);
    await owner.query('UPDATE companies SET state_code = NULL WHERE id = $1', [w.clientId]);
    await okBody(giveAll(w.partner, [w.clientId], (await newPlan(w.partner)).id));
    const [fee] = (await fees(w.firmOwner, w.houseId)).data;
    const r = await refused(invoice(w.firmOwner, w.houseId, [fee!.billId], w.itemId), 422, 'BILLING_FEE_CLIENT_STATE_MISSING');
    expect(r.body.error?.params).toEqual({ client: fee!.clientName });
    expect((await fees(w.firmOwner, w.houseId)).total).toBe(1);
  });
});
