import type { BillingInvoiceView, BillingOverview, EntitlementsView, PlanView, SubscriptionDetail } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { createHmac } from 'node:crypto';
import { Client, type Pool, type PoolClient } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DEMO_PASSWORD, demoEmail } from './helpers/live-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD, type ForeignFixtures } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
import type * as BillingModule from '../../src/modules/subscriptions/billing.service.js';
import type * as EntitlementsModule from '../../src/modules/subscriptions/subscriptions.entitlements.js';

/**
 * T-2201..T-2204 (M26) against a real database: plans, what a plan allows, bills, payments and renewals.
 * Each test makes its own partner, firm, company and plans, so nothing here touches the demo customers. Time passes by
 * moving the stored dates back.
 */
const SECRET = 'integration-test-webhook-secret';
process.env['PAYMENT_GATEWAY'] = 'mock';
process.env['PAYMENT_WEBHOOK_SECRET'] = SECRET;
process.env['RATE_LIMIT_MAX'] = '100000';

let app: FastifyInstance;
let owner: Client;
let pool: Pool;
let finance: string;
let platformAdmin: string;
let entitlements: typeof EntitlementsModule;
let billing: typeof BillingModule;
let settingsBefore: Record<string, unknown>;
let seq = 0;
const run = Date.now().toString(36);

interface Reply {
  status: number;
  body: { error?: { reason?: string; params?: Record<string, unknown> } } & Record<string, unknown>;
}

async function call(token: string, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  const req = request(app.server)[method](`/api/v1${path}`).set('authorization', `Bearer ${token}`).set(headers);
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

interface World extends ForeignFixtures {
  partner: string;
  firmOwner: string;
  business: string;
}

/** A new partner with one firm and one active client company, and somebody to sign in at each level. */
async function newWorld(): Promise<World> {
  const tag = `m26-${run}-${(seq += 1)}`;
  const ids = await createForeignFixtures(owner, tag);
  const users = await Promise.all([
    createScopedUser(owner, { tag: `${tag}-p`, roleSlug: 'partner-admin', scopeType: 'partner', scopeId: ids.foreignPartnerId }),
    createScopedUser(owner, { tag: `${tag}-f`, roleSlug: 'ca-owner', scopeType: 'ca_firm', scopeId: ids.foreignCaFirmId }),
    createScopedUser(owner, { tag: `${tag}-c`, roleSlug: 'business-owner', scopeType: 'company', scopeId: ids.foreignCompanyId }),
  ]);
  const [partner, firmOwner, business] = await Promise.all(users.map((u) => login(u.email, FIXTURE_PASSWORD)));
  return { ...ids, partner: partner!, firmOwner: firmOwner!, business: business! };
}

const ALL = ['feature.sales', 'feature.purchase', 'feature.expenses', 'feature.banking', 'feature.statement', 'feature.inventory', 'feature.gst_working', 'feature.posting'];

/** The firm keeps this client's books. */
const engage = (w: World) =>
  owner.query('INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id) VALUES ($1, $2, $3)', [w.foreignCaFirmId, w.foreignCompanyId, w.foreignPartnerId]);

async function newPlan(over: Record<string, unknown> = {}, publish = true): Promise<PlanView> {
  const plan = await okBody<PlanView>(
    call(finance, 'post', '/admin/plans', {
      code: `t-${run}-${(seq += 1)}`, name: `Test plan ${seq}`, audience: 'partner', billingCycle: 'month', basePrice: '1000', pricePerClient: '50', trialDays: 14, isPublic: true, sortOrder: 0,
      features: ALL, limits: [], ...over,
    }),
  );
  return publish ? okBody<PlanView>(call(finance, 'post', `/admin/plans/${plan.id}/status`, { version: plan.version, status: 'active' })) : plan;
}

const assign = (subjectType: 'partner' | 'company', subjectId: string, planId: string, start: 'trial' | 'bill_now' = 'trial') =>
  okBody<SubscriptionDetail>(call(platformAdmin, 'post', '/admin/subscriptions', { subjectType, subjectId, planId, start }));
const reload = (id: string) => okBody<SubscriptionDetail>(call(finance, 'get', `/admin/subscriptions/${id}`));
const overview = (token: string) => okBody<BillingOverview>(call(token, 'get', '/partner/billing/overview'));
const newLedgerGroup = (token: string) => call(token, 'post', '/masters/ledger-groups', { name: `Group ${(seq += 1)}`, nature: 'asset' });

const endTrial = (id: string) => owner.query("UPDATE subscriptions SET trial_ends_at = now() - interval '1 hour' WHERE id = $1", [id]);
/** Everything about the subscription and its bills happened `days` earlier. */
async function daysPass(id: string, days: number): Promise<void> {
  await owner.query('UPDATE subscriptions SET anchor_date = anchor_date - $2::int, current_period_start = current_period_start - $2::int, current_period_end = current_period_end - $2::int WHERE id = $1', [id, days]);
  await owner.query('UPDATE billing_invoices SET issued_on = issued_on - $2::int, due_on = due_on - $2::int, period_start = period_start - $2::int, period_end = period_end - $2::int WHERE subscription_id = $1', [id, days]);
}

const today = async () => (await owner.query<{ d: string }>("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS d")).rows[0]!.d;

async function notify(event: Record<string, unknown>, secret = SECRET): Promise<number> {
  const raw = JSON.stringify(event);
  const res = await request(app.server)
    .post('/api/v1/billing/webhooks/mock')
    .set('content-type', 'application/json')
    .set('x-payment-signature', createHmac('sha256', secret).update(raw).digest('hex'))
    .send(raw);
  return res.status;
}

async function inScope<T>(vars: Record<string, string>, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [k, v] of Object.entries(vars)) await client.query('SELECT set_config($1, $2, true)', [k, v]);
    return await fn(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

beforeAll(async () => {
  const { buildApp } = await import('../../src/app.js');
  entitlements = await import('../../src/modules/subscriptions/subscriptions.entitlements.js');
  billing = await import('../../src/modules/subscriptions/billing.service.js');
  ({ pool } = await import('../../src/db/client.js'));
  app = await readyTestApp(buildApp());
  owner = new Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await owner.connect();
  [finance, platformAdmin] = (await Promise.all([login(demoEmail('billing-finance'), DEMO_PASSWORD), login(demoEmail('platform-admin'), DEMO_PASSWORD)])) as [string, string];
  settingsBefore = (await owner.query<Record<string, unknown>>("SELECT * FROM billing_settings WHERE issuer_type = 'platform'")).rows[0]!;
}, 60_000);

beforeEach(async () => {
  await owner.query("UPDATE billing_settings SET tax_label = 'Tax', tax_rate = 18, payment_terms_days = 7, grace_days = 30 WHERE issuer_type = 'platform'");
});

afterAll(async () => {
  await owner?.query("UPDATE billing_settings SET tax_label = $1, tax_rate = $2, payment_terms_days = $3, grace_days = $4 WHERE issuer_type = 'platform'", [
    settingsBefore?.['tax_label'], settingsBefore?.['tax_rate'], settingsBefore?.['payment_terms_days'], settingsBefore?.['grace_days'],
  ]);
  await owner?.query("UPDATE plans SET status = 'archived' WHERE code LIKE $1", [`t-${run}-%`]);
  await owner?.end();
  await app?.close();
});

describe('plans', () => {
  it('ships Silver and Gold on sale at the agreed monthly prices, with the larger-business extras in Gold only', async () => {
    const { rows } = await owner.query<{ code: string; base_price: string; billing_cycle: string; status: string; keys: string[] }>(
      `SELECT p.code, p.base_price::text, p.billing_cycle, p.status, array_agg(e.key ORDER BY e.key) AS keys FROM plans p JOIN plan_entitlements e ON e.plan_id = p.id
        WHERE p.owner_type = 'platform' AND p.code IN ('silver', 'gold', 'diamond') GROUP BY p.id ORDER BY p.base_price`,
    );
    expect(rows.map((r) => [r.code, r.base_price, r.billing_cycle, r.status])).toEqual([['silver', '2000.00', 'month', 'active'], ['gold', '5000.00', 'month', 'active']]);
    expect(rows[0]!.keys).toEqual([...ALL].sort());
    expect(rows[1]!.keys).toEqual([...ALL, 'feature.approval_levels', 'feature.assistant', 'feature.budgets', 'feature.custom_roles', 'feature.group_reports'].sort());
  });

  it('lets finance create, change, publish and archive a plan, and guards against lost updates', async () => {
    const draft = await newPlan({ limits: [{ key: 'limit.companies', value: 100 }] }, false);
    expect(draft).toMatchObject({ status: 'draft', basePrice: '1000.00', pricePerClient: '50.00', subscriberCount: 0, limits: [{ key: 'limit.companies', value: 100 }] });
    const { code, audience: _audience, status: _status, ...rest } = draft;
    const edit = { ...rest, basePrice: '1200.50', limits: [] };
    const changed = await okBody<PlanView>(call(finance, 'put', `/admin/plans/${draft.id}`, edit));
    expect(changed).toMatchObject({ basePrice: '1200.50', limits: [], version: draft.version + 1 });
    await refused(call(finance, 'put', `/admin/plans/${draft.id}`, edit), 409, 'PLAN_VERSION_CONFLICT');
    await refused(call(finance, 'post', '/admin/plans', { ...rest, code, audience: 'partner' }), 409, 'PLAN_CODE_TAKEN');

    const archived = await okBody<PlanView>(call(finance, 'post', `/admin/plans/${draft.id}/status`, { version: changed.version, status: 'archived' }));
    await refused(call(finance, 'put', `/admin/plans/${draft.id}`, { ...edit, version: archived.version }), 409, 'PLAN_ARCHIVED');
  });

  it('refuses a price per client on a plan for a single business', async () => {
    await refused(call(finance, 'post', '/admin/plans', { code: `t-${run}-x`, name: 'X', audience: 'company', billingCycle: 'year', basePrice: '1', pricePerClient: '1', trialDays: 0, isPublic: false, sortOrder: 0, features: [], limits: [] }), 422, 'PLAN_PRICE_NOT_ALLOWED');
  });

  it('keeps prices with finance, and the platform\'s plans away from partners', async () => {
    const plan = await newPlan();
    expect((await call(platformAdmin, 'post', '/admin/plans', {})).status).toBe(403);
    expect((await call(platformAdmin, 'post', `/admin/plans/${plan.id}/status`, { version: 1, status: 'archived' })).status).toBe(403);
    const w = await newWorld();
    // A partner sells its own plans on the same routes (M43, `partner-client-billing.test.ts`): it sees none of these.
    expect((await okBody<{ items: unknown[] }>(call(w.partner, 'get', '/admin/plans'))).items).toEqual([]);
    await refused(call(w.partner, 'get', `/admin/plans/${plan.id}`), 404, 'PLAN_NOT_FOUND');
    await refused(call(w.firmOwner, 'get', '/admin/plans'), 403, 'RBAC_PERMISSION_MISSING');
    expect((await call(w.business, 'get', '/admin/plans')).status).toBe(403);
  });
});

describe('what a plan allows', () => {
  it('limits nothing and counts nothing without a plan', async () => {
    const w = await newWorld();
    expect(await okBody<EntitlementsView>(call(w.business, 'get', '/me/entitlements'))).toMatchObject({ hasPlan: false, readOnly: false, lockedFeatures: [], usage: [] });
    expect((await newLedgerGroup(w.business)).status).toBe(201);
    await inScope({ 'app.scope_type': 'company', 'app.company_id': w.foreignCompanyId }, (c) => entitlements.countPostedInvoice(c, w.foreignCompanyId));
  });

  it('gives a customer one published plan of the right kind', async () => {
    const w = await newWorld();
    const draft = await newPlan({}, false);
    const body = { subjectType: 'partner', subjectId: w.foreignPartnerId, start: 'trial' };
    await refused(call(platformAdmin, 'post', '/admin/subscriptions', { ...body, planId: draft.id }), 422, 'PLAN_NOT_AVAILABLE');
    const forCompanies = await newPlan({ audience: 'company', pricePerClient: '0' });
    await refused(call(platformAdmin, 'post', '/admin/subscriptions', { ...body, planId: forCompanies.id }), 422, 'PLAN_NOT_AVAILABLE');
    const plan = await newPlan();
    const sub = await assign('partner', w.foreignPartnerId, plan.id);
    expect(sub).toMatchObject({ state: 'trialing', readOnly: false, amountDue: '0.00', invoices: [] });
    await refused(call(platformAdmin, 'post', '/admin/subscriptions', { ...body, planId: plan.id }), 409, 'SUBSCRIPTION_EXISTS');
  });

  it('blocks changes to a missing feature but keeps old records readable, except computed GST figures', async () => {
    const w = await newWorld();
    const plan = await newPlan({ features: ['feature.purchase'] });
    await assign('partner', w.foreignPartnerId, plan.id);
    const r = await refused(call(w.business, 'post', '/sales/invoices', {}), 403, 'PLAN_FEATURE_NOT_INCLUDED');
    expect(r.body.error?.params).toEqual({ feature: 'feature.sales' });
    expect((await call(w.business, 'get', '/sales/invoices')).status).toBe(200);
    await refused(call(w.business, 'get', '/gst/gstr1'), 403, 'PLAN_FEATURE_NOT_INCLUDED');
    // GST setup belongs to billing, so it is in every plan.
    expect((await call(w.business, 'get', '/gst/settings')).status).toBe(200);
    expect((await newLedgerGroup(w.business)).status).toBe(201);
    const view = await okBody<EntitlementsView>(call(w.business, 'get', '/me/entitlements'));
    // A client learns what is locked, but not what its partner pays for.
    expect(view).toMatchObject({ hasPlan: true, planName: null, managedBy: 'partner', usage: [] });
    expect(view.lockedFeatures).toContain('feature.sales');
    expect(view.lockedFeatures).not.toContain('feature.purchase');
  });
  it('stops new and changed roles without custom roles in the plan, but still lets one be deleted (M48)', async () => {
    const w = await newWorld();
    const path = `/companies/${w.foreignCompanyId}/roles`;
    const body = { name: 'Front desk', permissionKeys: ['sales.view'] };
    const made = await okBody<{ roles: { id: string; kind: string }[] }>(call(w.business, 'post', path, body));
    const role = made.roles.find((r) => r.kind === 'own')!;
    await assign('partner', w.foreignPartnerId, (await newPlan()).id);
    await refused(call(w.business, 'post', path, { ...body, name: 'Another' }), 403, 'PLAN_FEATURE_NOT_INCLUDED');
    await refused(call(w.business, 'put', `${path}/${role.id}`, { ...body, expectedVersion: 1 }), 403, 'PLAN_FEATURE_NOT_INCLUDED');
    await okBody(call(w.business, 'get', path));
    const res = await request(app.server).delete(`/api/v1${path}/${role.id}`).set('authorization', `Bearer ${w.business}`);
    expect(res.status).toBe(200);
  });


  it('keeps budgets, approval levels, group reports and the helper to plans that include them', async () => {
    const extras: Array<['get' | 'post', string, unknown, string]> = [
      ['post', '/budgets', {}, 'feature.budgets'],
      ['post', '/settings/approval-rules', {}, 'feature.approval_levels'],
      ['get', '/company-groups', undefined, 'feature.group_reports'],
      ['post', '/assistant/ask', { question: 'How do I add a customer?' }, 'feature.assistant'],
    ];
    const [without, withAll] = [await newWorld(), await newWorld()];
    const company = { audience: 'company', pricePerClient: '0' };
    await assign('company', without.foreignCompanyId, (await newPlan(company)).id);
    await assign('company', withAll.foreignCompanyId, (await newPlan({ ...company, features: [...ALL, ...extras.map((e) => e[3])] })).id);
    for (const [method, path, body, feature] of extras) {
      const r = await refused(call(without.business, method, path, body), 403, 'PLAN_FEATURE_NOT_INCLUDED');
      expect(r.body.error?.params).toEqual({ feature });
      expect((await call(withAll.business, method, path, body)).body.error?.reason, path).not.toBe('PLAN_FEATURE_NOT_INCLUDED');
    }
    // Rules made on an earlier plan stay in force, so they can always be seen and removed.
    expect((await call(without.business, 'get', '/settings/approval-rules')).status).toBe(200);
    expect((await call(without.business, 'delete', '/settings/approval-rules/00000000-0000-4000-8000-000000000000')).body.error?.reason).not.toBe('PLAN_FEATURE_NOT_INCLUDED');
  });

  it('refuses posting on a plan that only lets people prepare work', async () => {
    const w = await newWorld();
    const plan = await newPlan({ features: ALL.filter((f) => f !== 'feature.posting') });
    await assign('partner', w.foreignPartnerId, plan.id);
    await inScope({ 'app.scope_type': 'company', 'app.company_id': w.foreignCompanyId }, async (c) => {
      await expect(entitlements.assertPostingAllowed(c, w.foreignCompanyId)).rejects.toMatchObject({ reason: 'PLAN_FEATURE_NOT_INCLUDED' });
    });
  });

  it('stops at the number of client companies and firm users', async () => {
    const w = await newWorld();
    const plan = await newPlan({ limits: [{ key: 'limit.companies', value: 1 }, { key: 'limit.practice_seats', value: 1 }] });
    const sub = await assign('partner', w.foreignPartnerId, plan.id);
    const company = { name: `Second ${run}`, partnerId: w.foreignPartnerId, stateCode: '27' };
    await refused(call(w.partner, 'post', '/companies', company), 409, 'PLAN_LIMIT_COMPANIES');
    const roles = await owner.query<{ id: string }>("SELECT id FROM roles WHERE slug = 'ca-staff' AND partner_id IS NULL");
    const invite = { email: `m26-${run}-${seq}@test.local`, fullName: 'New Person', phone: '+919800000001', roleIds: [roles.rows[0]!.id] };
    await refused(call(w.firmOwner, 'post', `/ca-firms/${w.foreignCaFirmId}/invitations`, invite), 409, 'PLAN_LIMIT_PRACTICE_SEATS');
    expect((await reload(sub.id)).usage.find((u) => u.key === 'limit.companies')).toEqual({ key: 'limit.companies', used: 1, limit: 1, level: 'reached' });

    const bigger = await newPlan();
    await okBody(call(platformAdmin, 'post', `/admin/subscriptions/${sub.id}/change-plan`, { version: sub.version, planId: bigger.id, when: 'now' }));
    expect((await call(w.partner, 'post', '/companies', company)).status).toBe(201);
    expect((await call(w.firmOwner, 'post', `/ca-firms/${w.foreignCaFirmId}/invitations`, invite)).status).toBe(201);
  });

  it('refuses the invoice after the monthly limit, and counts statement pages without refusing', async () => {
    const w = await newWorld();
    const plan = await newPlan({ audience: 'company', pricePerClient: '0', limits: [{ key: 'limit.invoices_per_month', value: 2 }, { key: 'limit.statement_pages_per_month', value: 10 }] });
    await assign('company', w.foreignCompanyId, plan.id);
    await inScope({ 'app.scope_type': 'company', 'app.company_id': w.foreignCompanyId }, async (c) => {
      await entitlements.countPostedInvoice(c, w.foreignCompanyId);
      await entitlements.countPostedInvoice(c, w.foreignCompanyId);
      await expect(entitlements.countPostedInvoice(c, w.foreignCompanyId)).rejects.toMatchObject({ reason: 'PLAN_LIMIT_INVOICES' });
      await entitlements.assertStatementPagesLeft(c, w.foreignCompanyId);
      await entitlements.countStatementPages(c, w.foreignCompanyId, 12);
      await expect(entitlements.assertStatementPagesLeft(c, w.foreignCompanyId)).rejects.toMatchObject({ reason: 'PLAN_LIMIT_STATEMENT_PAGES' });
    });
  });
});

describe('from trial to paid', () => {
  it('goes read-only after the trial, bills per client, and starts when the online payment is confirmed', async () => {
    const w = await newWorld();
    const plan = await newPlan();
    const { id } = await assign('partner', w.foreignPartnerId, plan.id);
    await endTrial(id);

    await refused(call(w.partner, 'post', '/companies', { name: 'Late', partnerId: w.foreignPartnerId, stateCode: '27' }), 403, 'SUBSCRIPTION_READ_ONLY');
    expect((await call(w.partner, 'get', '/companies')).status).toBe(200);
    // The client's own people are not punished for what the partner owes (Q-PLAN-13).
    expect((await newLedgerGroup(w.business)).status).toBe(201);

    const before = await overview(w.partner);
    expect(before.subscription).toMatchObject({ state: 'trial_ended', readOnly: true });
    expect(before.offers.map((o) => o.id)).toContain(plan.id);
    expect(before.onlinePayment).toBe('test');
    const chosen = await okBody<BillingOverview>(call(w.partner, 'post', '/partner/billing/choose-plan', { version: before.subscription!.version, planId: plan.id }));
    const bill = chosen.subscription!.invoices[0]!;
    expect(bill).toMatchObject({ kind: 'activation', status: 'open', clientCount: 1, subtotal: '1050.00', taxAmount: '189.00', total: '1239.00', periodStart: null });
    expect(chosen.subscription!.readOnly).toBe(true);

    const { checkoutUrl } = await okBody<{ checkoutUrl: string }>(call(w.partner, 'post', `/partner/billing/invoices/${bill.id}/checkout`));
    const ref = checkoutUrl.split('/').pop()!;
    const page = await request(app.server).get(`/api/v1/billing/mock/checkout/${ref}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('1239.00');

    expect(await notify({ ref, outcome: 'succeeded', amount: '1239.00' }, 'wrong-secret-wrong-secret')).toBe(400);
    expect((await reload(id)).state).toBe('trial_ended');
    expect(await notify({ ref, outcome: 'failed', amount: '1239.00' })).toBe(204);
    expect((await reload(id)).state).toBe('trial_ended');
    const paid = await request(app.server).post(`/api/v1/billing/mock/checkout/${ref}/succeeded`).type('form').send('');
    expect(paid.status).toBe(303);
    expect(await notify({ ref, outcome: 'succeeded', amount: '1239.00' })).toBe(204);

    const after = await reload(id);
    expect(after).toMatchObject({ state: 'active', readOnly: false, amountDue: '0.00', currentPeriodStart: await today() });
    expect(after.invoices).toHaveLength(1);
    expect(after.invoices[0]).toMatchObject({ status: 'paid', paidVia: 'gateway', periodStart: await today() });
  });

  it('parks a payment that does not fit an open bill for finance to look at', async () => {
    const w = await newWorld();
    const { id, invoices } = await assign('partner', w.foreignPartnerId, (await newPlan()).id, 'bill_now');
    const bill = invoices[0]!;
    const checkout = async () => (await okBody<{ checkoutUrl: string }>(call(w.partner, 'post', `/partner/billing/invoices/${bill.id}/checkout`))).checkoutUrl.split('/').pop()!;
    const [short, twice] = [await checkout(), await checkout()];
    expect(await notify({ ref: short, outcome: 'succeeded', amount: '1.00' })).toBe(204);
    expect((await reload(id)).invoices[0]!.status).toBe('open');
    await okBody(call(finance, 'post', `/admin/billing/invoices/${bill.id}/mark-paid`, { paidOn: await today(), reference: 'Bank transfer 1' }));
    expect(await notify({ ref: twice, outcome: 'succeeded', amount: bill.total })).toBe(204);
    const attempts = await owner.query<{ status: string }>('SELECT status FROM payment_attempts WHERE billing_invoice_id = $1', [bill.id]);
    expect(attempts.rows.map((r) => r.status)).toEqual(['unapplied', 'unapplied']);
  });

  it('starts a free plan at once, without a bill', async () => {
    const w = await newWorld();
    const { id } = await assign('partner', w.foreignPartnerId, (await newPlan()).id);
    const free = await newPlan({ basePrice: '0', pricePerClient: '0' });
    const { version } = await reload(id);
    const now = await okBody<BillingOverview>(call(w.partner, 'post', '/partner/billing/choose-plan', { version, planId: free.id }));
    expect(now.subscription).toMatchObject({ state: 'active', invoices: [], plan: { id: free.id } });
  });

  it('starts an upgrade from a free plan when its bill is paid, and never stops the free plan over that bill', async () => {
    const w = await newWorld();
    const free = await newPlan({ basePrice: '0', pricePerClient: '0', billingCycle: 'year' });
    const paid = await newPlan();
    const sub = await assign('partner', w.foreignPartnerId, free.id, 'bill_now');
    expect((await overview(w.partner)).pickStarts).toBe('payment');
    const pick = async (planId: string) => {
      const { version } = await reload(sub.id);
      return okBody<BillingOverview>(call(w.partner, 'post', '/partner/billing/choose-plan', { version, planId }));
    };
    expect((await pick(paid.id)).subscription).toMatchObject({ plan: { id: free.id }, nextPlan: null, invoices: [{ kind: 'activation', status: 'open' }] });
    expect((await pick(free.id)).subscription).toMatchObject({ plan: { id: free.id }, invoices: [{ status: 'void' }] });
    const bill = (await pick(paid.id)).subscription!.invoices.find((i) => i.status === 'open')!;
    await owner.query('UPDATE billing_invoices SET due_on = due_on - 90, issued_on = issued_on - 90 WHERE id = $1', [bill.id]);
    expect(await reload(sub.id)).toMatchObject({ state: 'active', readOnly: false });
    await okBody(call(finance, 'post', `/admin/billing/invoices/${bill.id}/mark-paid`, { paidOn: await today(), reference: 'UPI' }));
    expect(await reload(sub.id)).toMatchObject({ state: 'active', plan: { id: paid.id }, currentPeriodStart: await today() });
    expect((await overview(w.partner)).pickStarts).toBe('renewal');
  });

  it('does not let a customer pick a plan that is not offered', async () => {
    const w = await newWorld();
    const { version } = await assign('partner', w.foreignPartnerId, (await newPlan()).id);
    await refused(call(w.partner, 'post', '/partner/billing/choose-plan', { version, planId: (await newPlan({ isPublic: false })).id }), 422, 'PLAN_NOT_AVAILABLE');
  });
});

describe('bills over time', () => {
  it('renews once, with the change of plan the customer asked for', async () => {
    const w = await newWorld();
    const sub = await assign('partner', w.foreignPartnerId, (await newPlan()).id, 'bill_now');
    const next = await newPlan({ basePrice: '2000', pricePerClient: '0', billingCycle: 'year' });
    const chosen = await okBody<BillingOverview>(call(w.partner, 'post', '/partner/billing/choose-plan', { version: sub.version, planId: next.id }));
    expect(chosen.subscription).toMatchObject({ plan: { id: sub.plan.id }, nextPlan: { id: next.id } });
    await daysPass(sub.id, 32);
    await billing.runRenewals(pool);
    await billing.runRenewals(pool);
    const after = await reload(sub.id);
    expect(after).toMatchObject({ plan: { id: next.id }, nextPlan: null, state: 'past_due' });
    expect(after.invoices).toHaveLength(2);
    expect(after.invoices[0]).toMatchObject({ total: '2360.00', kind: 'period' });
    expect(after.currentPeriodEnd! > (await today())).toBe(true);
  });

  it('warns first, stops changes after the grace days, and starts again when paid without billing the stopped time', async () => {
    const w = await newWorld();
    const sub = await assign('partner', w.foreignPartnerId, (await newPlan()).id, 'bill_now');
    await daysPass(sub.id, 20);
    expect((await reload(sub.id)).state).toBe('past_due');
    await daysPass(sub.id, 70);
    expect(await reload(sub.id)).toMatchObject({ state: 'suspended', readOnly: true });
    await billing.runRenewals(pool);
    expect((await reload(sub.id)).invoices).toHaveLength(1);

    const bill = (await reload(sub.id)).invoices[0]!;
    await refused(call(finance, 'post', `/admin/billing/invoices/${bill.id}/mark-paid`, { paidOn: '2099-01-01', reference: 'x' }), 422, 'BILLING_PAID_ON_INVALID');
    await okBody(call(finance, 'post', `/admin/billing/invoices/${bill.id}/mark-paid`, { paidOn: await today(), reference: 'NEFT 42' }));
    await refused(call(finance, 'post', `/admin/billing/invoices/${bill.id}/void`, { reason: 'too late' }), 409, 'BILLING_INVOICE_STATE_INVALID');
    const after = await reload(sub.id);
    expect(after).toMatchObject({ state: 'active', readOnly: false, currentPeriodStart: await today() });
    expect(after.invoices.filter((i) => i.status === 'open')).toHaveLength(1);
  });

  it('keeps a cancelled plan until its time is over, and lets the customer come back', async () => {
    const w = await newWorld();
    const plan = await newPlan();
    const sub = await assign('partner', w.foreignPartnerId, plan.id, 'bill_now');
    await okBody(call(finance, 'post', `/admin/billing/invoices/${sub.invoices[0]!.id}/mark-paid`, { paidOn: await today(), reference: 'UPI' }));
    const cancelled = await okBody<BillingOverview>(call(w.partner, 'post', '/partner/billing/cancel', { version: sub.version }));
    expect(cancelled.subscription).toMatchObject({ state: 'cancelled', readOnly: false });
    await daysPass(sub.id, 40);
    await billing.runRenewals(pool);
    const ended = await reload(sub.id);
    expect(ended).toMatchObject({ state: 'ended', readOnly: true });
    expect(ended.invoices).toHaveLength(1);
    const back = await okBody<BillingOverview>(call(w.partner, 'post', '/partner/billing/choose-plan', { version: ended.version, planId: plan.id }));
    expect(back.subscription!.invoices[0]).toMatchObject({ kind: 'activation', status: 'open' });
  });

  it('gives every bill its own number, even for customers added at the same moment', async () => {
    const plan = await newPlan();
    const worlds = await Promise.all([newWorld(), newWorld(), newWorld()]);
    const subs = await Promise.all(worlds.map((w) => assign('partner', w.foreignPartnerId, plan.id, 'bill_now')));
    const numbers = subs.map((s) => s.invoices[0]!.number);
    expect(new Set(numbers).size).toBe(3);
  });

  it('adds no tax until finance enters a rate', async () => {
    await owner.query("UPDATE billing_settings SET tax_label = NULL, tax_rate = NULL WHERE issuer_type = 'platform'");
    const w = await newWorld();
    const sub = await assign('partner', w.foreignPartnerId, (await newPlan()).id, 'bill_now');
    expect(sub.invoices[0]).toMatchObject({ taxLabel: null, taxAmount: '0.00', total: '1050.00' });
  });
});

describe('documents that change without a route of their own feature', () => {
  /** A document of company `w` waiting for review. The plan is checked before the document itself is read. */
  async function waiting(w: World, documentType: string, module: string): Promise<string> {
    const author = (await owner.query<{ user_id: string }>("SELECT user_id FROM user_role_assignments WHERE scope_type = 'company' AND scope_id = $1", [w.foreignCompanyId])).rows[0]!.user_id;
    const { rows } = await owner.query<{ id: string }>(
      `INSERT INTO review_items (company_id, document_type, document_id, module, state, policy, policy_source, route, ca_firm_id, created_by, submitted_by, submitted_at, document_date, amount)
       VALUES ($1, $2, gen_random_uuid(), $3, 'submitted', 'practice', 'company', 'practice', $4, $5, $5, now(), current_date, 100) RETURNING id`,
      [w.foreignCompanyId, documentType, module, w.foreignCaFirmId, author],
    );
    return rows[0]!.id;
  }

  it('stops a firm from deciding reviews when its partner has not paid, and leaves the business alone', async () => {
    const w = await newWorld();
    await engage(w);
    const inBooks = { 'x-company-id': w.foreignCompanyId };
    await endTrial((await assign('partner', w.foreignPartnerId, (await newPlan()).id)).id);
    const item = await waiting(w, 'manual_voucher', 'accounting');
    await refused(call(w.firmOwner, 'post', `/review/items/${item}/approve`, { expectedVersion: 1, confirmed: true }, inBooks), 403, 'SUBSCRIPTION_READ_ONLY');
    await refused(call(w.firmOwner, 'post', `/review/items/${item}/reject`, { expectedVersion: 1, comment: 'No' }, inBooks), 403, 'SUBSCRIPTION_READ_ONLY');
    const own = await call(w.business, 'post', `/review/items/${item}/withdraw`, { expectedVersion: 1 });
    expect(own.body.error?.reason).not.toBe('SUBSCRIPTION_READ_ONLY');
  });

  it('refuses a review decision on a feature the plan leaves out', async () => {
    const w = await newWorld();
    await assign('partner', w.foreignPartnerId, (await newPlan({ features: ['feature.purchase'] })).id);
    const item = await waiting(w, 'sales_invoice', 'sales');
    await refused(call(w.business, 'post', `/review/items/${item}/withdraw`, { expectedVersion: 1 }), 403, 'PLAN_FEATURE_NOT_INCLUDED');
  });

  it('skips a repeating expense while the plan is stopped, without pausing it', async () => {
    const scan = await import('../../src/modules/expenses/expenses.recurring.scan.js');
    const w = await newWorld();
    const user = (await owner.query<{ user_id: string }>("SELECT user_id FROM user_role_assignments WHERE scope_type = 'company' AND scope_id = $1", [w.foreignCompanyId])).rows[0]!.user_id;
    await owner.query("INSERT INTO company_feature_toggles (company_id, feature_key, enabled, updated_by) VALUES ($1, 'recurring_expenses', true, $2)", [w.foreignCompanyId, user]);
    const { rows } = await owner.query<{ id: string }>(
      `INSERT INTO expense_recurring_profiles (company_id, name, template, interval_unit, interval_count, day_of_month, start_date, next_run_date, owner_user_id, created_by)
       VALUES ($1, 'Rent', '{}', 'month', 1, 1, current_date - 40, current_date - 1, $2, $2) RETURNING id`,
      [w.foreignCompanyId, user],
    );
    const id = rows[0]!.id;
    await endTrial((await assign('company', w.foreignCompanyId, (await newPlan({ audience: 'company', pricePerClient: '0' })).id)).id);
    expect(await scan.processProfile(pool, { id, companyId: w.foreignCompanyId, ownerUserId: user })).toBe('skipped_plan');
    const after = (await owner.query<{ status: string }>('SELECT status FROM expense_recurring_profiles WHERE id = $1', [id])).rows[0]!;
    expect(after.status).toBe('active');
    // Not left behind for the real scan of the shared test database.
    await owner.query("UPDATE expense_recurring_profiles SET status = 'ended', next_run_date = NULL WHERE id = $1", [id]);
  });
});

describe('separation between customers', () => {
  it('never shows or pays another customer\'s bill', async () => {
    const [a, b] = [await newWorld(), await newWorld()];
    const sub = await assign('partner', a.foreignPartnerId, (await newPlan()).id, 'bill_now');
    const bill: BillingInvoiceView = sub.invoices[0]!;
    await refused(call(b.partner, 'get', `/partner/billing/invoices/${bill.id}`), 404, 'BILLING_INVOICE_NOT_FOUND');
    await refused(call(b.partner, 'post', `/partner/billing/invoices/${bill.id}/checkout`), 404, 'BILLING_INVOICE_NOT_FOUND');
    expect((await overview(b.partner)).subscription).toBeNull();
    // Nor may a client company see what its partner pays.
    expect(await okBody<BillingOverview>(call(a.business, 'get', '/billing/overview'))).toMatchObject({ subscription: null, managedByPartner: expect.stringContaining('Foreign Partner') as string, offers: [] });
  });

  it('keeps a client\'s own plan and bills away from the accountant working in its books', async () => {
    const w = await newWorld();
    const sub = await assign('company', w.foreignCompanyId, (await newPlan({ audience: 'company', pricePerClient: '0' })).id, 'bill_now');
    await engage(w);
    const inBooks = { 'x-company-id': w.foreignCompanyId };
    expect((await call(w.firmOwner, 'get', '/masters/ledger-groups', undefined, inBooks)).status).toBe(200);
    await refused(call(w.firmOwner, 'get', '/billing/overview', undefined, inBooks), 403, 'TENANCY_SCOPE_FORBIDDEN');
    await refused(call(w.firmOwner, 'post', '/billing/cancel', { version: sub.version }, inBooks), 403, 'TENANCY_SCOPE_FORBIDDEN');
    expect((await okBody<BillingOverview>(call(w.business, 'get', '/billing/overview'))).subscription).toMatchObject({ id: sub.id, cancelled: false });
  });

  it('checks authority before it says anything about another customer\'s plan', async () => {
    const [a, b] = [await newWorld(), await newWorld()];
    await endTrial((await assign('company', b.foreignCompanyId, (await newPlan({ audience: 'company', pricePerClient: '0' })).id)).id);
    const role = (await owner.query<{ id: string }>("SELECT id FROM roles WHERE slug = 'business-owner' AND partner_id IS NULL")).rows[0]!.id;
    const user = (await owner.query<{ user_id: string }>("SELECT user_id FROM user_role_assignments WHERE scope_type = 'company' AND scope_id = $1", [a.foreignCompanyId])).rows[0]!.user_id;
    await refused(call(a.business, 'post', `/users/${user}/role-assignments`, { roleId: role, scopeType: 'company', scopeId: b.foreignCompanyId }), 403, 'RBAC_AUTHORITY_MISSING');
    await owner.query("UPDATE companies SET status = 'suspended' WHERE id = $1", [b.foreignCompanyId]);
    const r = await call(a.partner, 'patch', `/companies/${b.foreignCompanyId}`, { status: 'active' });
    expect(r.status).toBeGreaterThanOrEqual(403);
    expect(r.body.error?.reason).not.toMatch(/PLAN|SUBSCRIPTION/);
  });

  it('refuses, in the database itself, a customer writing its own subscription or bill', async () => {
    const w = await newWorld();
    const sub = await assign('partner', w.foreignPartnerId, (await newPlan()).id, 'bill_now');
    await inScope({ 'app.scope_type': 'partner', 'app.partner_id': w.foreignPartnerId }, async (c) => {
      expect((await c.query('SELECT 1 FROM subscriptions WHERE id = $1', [sub.id])).rowCount).toBe(1);
      expect((await c.query("UPDATE subscriptions SET trial_ends_at = now() + interval '1 year' WHERE id = $1", [sub.id])).rowCount).toBe(0);
      expect((await c.query("UPDATE billing_invoices SET status = 'paid' WHERE subscription_id = $1", [sub.id])).rowCount).toBe(0);
      expect((await c.query('SELECT 1 FROM payment_attempts')).rowCount).toBe(0);
    });
    await inScope({ 'app.scope_type': 'company', 'app.company_id': w.foreignCompanyId }, async (c) => {
      expect((await c.query('SELECT 1 FROM subscriptions')).rowCount).toBe(0);
      expect((await c.query('SELECT 1 FROM plans')).rowCount).toBe(0);
    });
  });
});
