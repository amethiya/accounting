import type { AdminHome, BillingInvoiceView, BillingOverview, PlanView, ReferralListResponse, ReferralOverview, ReferralSettingsView, ReferralView, SubscriptionDetail } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { createHmac } from 'node:crypto';
import { Client, type Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DEMO_PASSWORD, demoEmail } from './helpers/live-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD, type ForeignFixtures } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * Refer and earn (M26) against a real database: codes, who may use one, money off on bills, the reward, and staff's rules.
 * Every test makes its own customers. Tax is 18%, a plan costs 2,000, so a bill is 2,360.
 */
const SECRET = 'integration-test-webhook-secret';
process.env['PAYMENT_GATEWAY'] = 'mock';
process.env['PAYMENT_WEBHOOK_SECRET'] = SECRET;
process.env['RATE_LIMIT_MAX'] = '100000';
process.env['WEBSITE_URL'] = 'https://site.test/';

let app: FastifyInstance;
let owner: Client;
let pool: Pool;
let finance: string;
let platformAdmin: string;
let planId: string;
let firmPlanId: string;
let taxBefore: { tax_label: string | null; tax_rate: string | null };
let seq = 0;
const run = Date.now().toString(36);

interface Reply {
  status: number;
  body: { error?: { reason?: string } } & Record<string, unknown>;
}

async function call(token: string, method: 'get' | 'post' | 'put', path: string, body?: unknown): Promise<Reply> {
  const req = request(app.server)[method](`/api/v1${path}`).set('authorization', `Bearer ${token}`);
  const res = body === undefined ? await req : await req.send(body as object);
  return { status: res.status, body: res.body as Reply['body'] };
}
async function ok<T>(reply: Promise<Reply>): Promise<T> {
  const r = await reply;
  if (r.status >= 300) throw new Error(`${r.status} ${JSON.stringify(r.body)}`);
  return r.body as T;
}
async function refused(reply: Promise<Reply>, status: number, reason: string): Promise<void> {
  const r = await reply;
  expect({ status: r.status, reason: r.body.error?.reason }, JSON.stringify(r.body)).toEqual({ status, reason });
}
async function login(email: string, password: string): Promise<string> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login ${email}: ${res.status}`);
  return (res.body as { accessToken: string }).accessToken;
}

interface World extends ForeignFixtures {
  tag: string;
  business: string;
  partner: string;
}
/** A partner with one client company, and an owner to sign in for each. */
async function newWorld(): Promise<World> {
  const tag = `ref-${run}-${(seq += 1)}`;
  const ids = await createForeignFixtures(owner, tag);
  const c = await createScopedUser(owner, { tag: `${tag}-c`, roleSlug: 'business-owner', scopeType: 'company', scopeId: ids.foreignCompanyId });
  const p = await createScopedUser(owner, { tag: `${tag}-p`, roleSlug: 'partner-admin', scopeType: 'partner', scopeId: ids.foreignPartnerId });
  const [business, partner] = await Promise.all([login(c.email, FIXTURE_PASSWORD), login(p.email, FIXTURE_PASSWORD)]);
  return { ...ids, tag, business: business!, partner: partner! };
}

async function newPlan(audience: 'company' | 'partner', basePrice: string): Promise<string> {
  const plan = await ok<PlanView>(
    call(finance, 'post', '/admin/plans', {
      code: `r-${run}-${(seq += 1)}`, name: `Referral plan ${seq}`, audience, billingCycle: 'month', basePrice, pricePerClient: '0', trialDays: 14, isPublic: true, sortOrder: 0, features: ['feature.sales'], limits: [],
    }),
  );
  await ok(call(finance, 'post', `/admin/plans/${plan.id}/status`, { version: plan.version, status: 'active' }));
  return plan.id;
}

const subscribe = (w: World, over: Record<string, unknown> = {}) =>
  call(platformAdmin, 'post', '/admin/subscriptions', { subjectType: 'company', subjectId: w.foreignCompanyId, planId, start: 'trial', ...over });
const page = (token: string, base = '/billing') => ok<ReferralOverview>(call(token, 'get', `${base}/referral`));
const useCode = (token: string, code: string, base = '/billing') => call(token, 'post', `${base}/referral/use-code`, { code });
const pay = (bill: BillingInvoiceView) => ok<BillingInvoiceView>(call(finance, 'post', `/admin/billing/invoices/${bill.id}/mark-paid`, { paidOn: bill.issuedOn, reference: 'UTR 1' }));
const activate = (s: SubscriptionDetail) => ok<SubscriptionDetail>(call(platformAdmin, 'post', `/admin/subscriptions/${s.id}/activate`, { version: s.version }));

/** A company that buys from the platform and has its code. */
async function referrer(): Promise<{ w: World; code: string; sub: SubscriptionDetail }> {
  const w = await newWorld();
  const sub = await ok<SubscriptionDetail>(subscribe(w));
  return { w, sub, code: (await page(w.business)).code! };
}

async function rules(over: Partial<{ enabled: boolean; referrerReward: string; friendReward: string }>): Promise<ReferralSettingsView> {
  const now = await ok<ReferralSettingsView>(call(finance, 'get', '/admin/referrals/settings'));
  return ok<ReferralSettingsView>(call(finance, 'put', '/admin/referrals/settings', { ...now, ...over }));
}

beforeAll(async () => {
  const { buildApp } = await import('../../src/app.js');
  ({ pool } = await import('../../src/db/client.js'));
  app = await readyTestApp(buildApp());
  owner = new Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await owner.connect();
  [finance, platformAdmin] = (await Promise.all([login(demoEmail('billing-finance'), DEMO_PASSWORD), login(demoEmail('platform-admin'), DEMO_PASSWORD)])) as [string, string];
  taxBefore = (await owner.query<typeof taxBefore>("SELECT tax_label, tax_rate FROM billing_settings WHERE issuer_type = 'platform'")).rows[0]!;
  await owner.query("UPDATE billing_settings SET tax_label = 'Tax', tax_rate = 18 WHERE issuer_type = 'platform'");
  planId = await newPlan('company', '2000');
  firmPlanId = await newPlan('partner', '1000');
}, 60_000);

beforeEach(async () => {
  await rules({ enabled: true, referrerReward: '500', friendReward: '500' });
});

afterAll(async () => {
  await owner?.query('UPDATE referral_settings SET enabled = false, referrer_reward = 500, friend_reward = 500');
  await owner?.query("UPDATE billing_settings SET tax_label = $1, tax_rate = $2 WHERE issuer_type = 'platform'", [taxBefore?.tax_label, taxBefore?.tax_rate]);
  await owner?.query("UPDATE plans SET status = 'archived' WHERE code LIKE $1", [`r-${run}-%`]);
  await owner?.end();
  await app?.close();
});

describe('the customer\'s page', () => {
  it('gives one lasting code and a link to the website', async () => {
    const { w, code } = await referrer();
    const again = await page(w.business);
    expect(again).toMatchObject({ available: true, code, link: `https://site.test/contact?ref=${code}`, referrerReward: '500.00', friendReward: '500.00', balance: '0.00', friends: [], canUseCode: true });
  });

  it('is closed while the programme is off, without a plan, and to a partner\'s client', async () => {
    const none = await newWorld();
    expect(await page(none.business)).toMatchObject({ available: false, code: null, link: null, canUseCode: false });

    const sold = await newWorld();
    await ok(call(platformAdmin, 'post', '/admin/subscriptions', { subjectType: 'partner', subjectId: sold.foreignPartnerId, planId: firmPlanId, start: 'trial' }));
    const own = await ok<PlanView>(call(sold.partner, 'post', '/admin/plans', { code: 'mine', name: 'Mine', audience: 'company', billingCycle: 'month', basePrice: '100', pricePerClient: '0', trialDays: 14, isPublic: true, sortOrder: 0, features: ['feature.sales'], limits: [] }));
    await ok(call(sold.partner, 'post', `/admin/plans/${own.id}/status`, { version: own.version, status: 'active' }));
    const { code } = await referrer();
    const body = { subjectType: 'company', subjectId: sold.foreignCompanyId, planId: own.id, start: 'trial' };
    await refused(call(sold.partner, 'post', '/admin/subscriptions', { ...body, referralCode: code }), 409, 'REFERRAL_NOT_AVAILABLE');
    await ok(call(sold.partner, 'post', '/admin/subscriptions', body));
    expect(await page(sold.business)).toMatchObject({ available: false, code: null });
    await refused(useCode(sold.business, code), 409, 'REFERRAL_NOT_AVAILABLE');
    // The partner itself is the platform's customer.
    expect(await page(sold.partner, '/partner/billing')).toMatchObject({ available: true });

    const { w } = await referrer();
    await rules({ enabled: false });
    expect(await page(w.business)).toMatchObject({ available: false, code: null });
    await refused(useCode(w.business, code), 409, 'REFERRAL_NOT_AVAILABLE');
  });
});

describe('from a shared code to money off', () => {
  it('takes the friend\'s credit off the first bill after tax, and rewards the referrer once that bill is paid', async () => {
    const a = await referrer();
    const friend = await newWorld();
    const sub = await ok<SubscriptionDetail>(subscribe(friend, { start: 'bill_now', referralCode: a.code.toLowerCase() }));
    const bill = sub.invoices[0]!;
    expect(bill).toMatchObject({ status: 'open', subtotal: '2000.00', taxAmount: '360.00', total: '2360.00', creditApplied: '500.00', payable: '1860.00' });
    expect(sub.amountDue).toBe('1860.00');

    const waiting = await page(a.w.business);
    expect(waiting.balance).toBe('0.00');
    // Only enough of the name to recognise the friend.
    expect(waiting.friends).toMatchObject([{ name: 'For•••', status: 'joined', reward: '500.00' }]);
    expect(JSON.stringify(waiting)).not.toContain(friend.foreignCompanyId);

    // The platform's income counts the money that arrived, not the part paid with credit.
    const income = async () => {
      const { money } = await ok<AdminHome>(call(platformAdmin, 'get', '/admin/home'));
      return [money!.collectedThisMonth, money!.receivedByMonth.at(-1)!.amount].map(Number);
    };
    const [collected, received] = await income();
    await pay(bill);
    expect(await income()).toEqual([collected! + 1860, received! + 1860]);
    expect(await page(a.w.business)).toMatchObject({ balance: '500.00', earnedTotal: '500.00', usedTotal: '0.00', friends: [{ status: 'earned' }] });
    expect(await page(friend.business)).toMatchObject({ balance: '0.00', earnedTotal: '500.00', usedTotal: '500.00', canUseCode: false });

    // The referrer's own next bill is lower, and a second payment by the friend earns nothing more.
    const own = await activate(a.sub);
    expect(own.invoices[0]).toMatchObject({ creditApplied: '500.00', payable: '1860.00' });
    expect((await page(a.w.business)).balance).toBe('0.00');
    const next = await ok<SubscriptionDetail>(call(platformAdmin, 'get', `/admin/subscriptions/${sub.id}`));
    await owner.query('UPDATE subscriptions SET anchor_date = anchor_date - 40, current_period_start = current_period_start - 40, current_period_end = current_period_end - 40 WHERE id = $1', [next.id]);
    const { runRenewals } = await import('../../src/modules/subscriptions/billing.service.js');
    await runRenewals(pool);
    const renewed = await ok<SubscriptionDetail>(call(platformAdmin, 'get', `/admin/subscriptions/${sub.id}`));
    await pay(renewed.invoices.find((b) => b.status === 'open')!);
    expect(await page(a.w.business)).toMatchObject({ balance: '0.00', earnedTotal: '500.00' });
  });

  it('charges the lower amount online, and the exact lower payment settles the bill', async () => {
    const a = await referrer();
    const friend = await newWorld();
    const sub = await ok<SubscriptionDetail>(subscribe(friend, { start: 'bill_now', referralCode: a.code }));
    const { checkoutUrl } = await ok<{ checkoutUrl: string }>(call(friend.business, 'post', `/billing/invoices/${sub.invoices[0]!.id}/checkout`, {}));
    const raw = JSON.stringify({ ref: checkoutUrl.split('/').pop(), outcome: 'succeeded', amount: '1860.00' });
    const res = await request(app.server).post('/api/v1/billing/webhooks/mock').set('content-type', 'application/json').set('x-payment-signature', createHmac('sha256', SECRET).update(raw).digest('hex')).send(raw);
    expect(res.status).toBe(204);
    expect((await ok<BillingOverview>(call(friend.business, 'get', '/billing/overview'))).subscription!.invoices[0]).toMatchObject({ status: 'paid', paidVia: 'gateway' });
    expect((await page(a.w.business)).balance).toBe('500.00');
  });

  it('starts the plan by itself when credit covers the whole bill, without rewarding anybody until money is paid', async () => {
    await rules({ friendReward: '3000' });
    const a = await referrer();
    const friend = await newWorld();
    await ok(subscribe(friend));
    expect(await ok<ReferralOverview>(useCode(friend.business, a.code))).toMatchObject({ balance: '3000.00', canUseCode: false });
    const before = await ok<BillingOverview>(call(friend.business, 'get', '/billing/overview'));
    const after = await ok<BillingOverview>(call(friend.business, 'post', '/billing/choose-plan', { version: before.subscription!.version, planId }));
    expect(after.subscription).toMatchObject({ state: 'active', amountDue: '0.00', invoices: [{ status: 'paid', paidVia: 'credit', creditApplied: '2360.00', payable: '0.00' }] });
    expect((await page(friend.business)).balance).toBe('640.00');
    expect((await page(a.w.business)).friends).toMatchObject([{ status: 'joined' }]);
    expect((await page(a.w.business)).balance).toBe('0.00');
  });

  it('gives the credit back when a bill is cancelled or replaced', async () => {
    const a = await referrer();
    const friend = await newWorld();
    await ok(subscribe(friend, { referralCode: a.code }));
    const pick = async () => {
      const now = await ok<BillingOverview>(call(friend.business, 'get', '/billing/overview'));
      return ok<BillingOverview>(call(friend.business, 'post', '/billing/choose-plan', { version: now.subscription!.version, planId }));
    };
    await pick();
    const second = await pick();
    const open = second.subscription!.invoices.filter((b) => b.status === 'open');
    expect(open).toMatchObject([{ creditApplied: '500.00' }]);
    expect((await page(friend.business)).balance).toBe('0.00');
    await ok(call(finance, 'post', `/admin/billing/invoices/${open[0]!.id}/void`, { reason: 'Wrong plan' }));
    expect(await page(friend.business)).toMatchObject({ balance: '500.00', usedTotal: '0.00' });
  });

  it('keeps the amounts promised on the day of joining, also after the programme is turned off', async () => {
    const a = await referrer();
    const friend = await newWorld();
    const sub = await ok<SubscriptionDetail>(subscribe(friend, { start: 'bill_now', referralCode: a.code }));
    await rules({ enabled: false, referrerReward: '50', friendReward: '10' });
    await pay(sub.invoices[0]!);
    expect(await page(a.w.business)).toMatchObject({ available: false, balance: '500.00' });
  });

  it('works for an accounting firm that brings in another firm', async () => {
    const [x, y] = [await newWorld(), await newWorld()];
    const give = (w: World, over: Record<string, unknown>) => ok<SubscriptionDetail>(call(platformAdmin, 'post', '/admin/subscriptions', { subjectType: 'partner', subjectId: w.foreignPartnerId, planId: firmPlanId, ...over }));
    await give(x, { start: 'trial' });
    const { code } = await page(x.partner, '/partner/billing');
    const sub = await give(y, { start: 'bill_now', referralCode: code });
    await pay(sub.invoices[0]!);
    expect((await page(x.partner, '/partner/billing')).balance).toBe('500.00');
  });
});

describe('who may use a code', () => {
  it('refuses a wrong code, its own code, a connected customer, a second code and one after paying', async () => {
    const a = await referrer();
    const b = await referrer();
    await refused(useCode(a.w.business, 'ZZZZZZZZ'), 422, 'REFERRAL_CODE_UNKNOWN');
    expect((await useCode(a.w.business, 'no')).status).toBe(400);
    await refused(useCode(a.w.business, a.code), 422, 'REFERRAL_CODE_OWN');

    await ok(useCode(b.w.business, a.code));
    await refused(useCode(b.w.business, a.code), 409, 'REFERRAL_ALREADY_USED');
    // Two customers cannot bring in each other.
    await refused(useCode(a.w.business, b.code), 422, 'REFERRAL_CODE_OWN');

    const paid = await referrer();
    await pay((await activate(paid.sub)).invoices[0]!);
    await refused(useCode(paid.w.business, a.code), 409, 'REFERRAL_NOT_NEW');
  });

  it('refuses a partner\'s own client and two businesses run by the same person', async () => {
    const w = await newWorld();
    await ok(call(platformAdmin, 'post', '/admin/subscriptions', { subjectType: 'partner', subjectId: w.foreignPartnerId, planId: firmPlanId, start: 'trial' }));
    const { code } = await page(w.partner, '/partner/billing');
    await refused(subscribe(w, { referralCode: code }), 422, 'REFERRAL_CODE_OWN');

    const a = await referrer();
    const other = await newWorld();
    await owner.query(
      `INSERT INTO user_role_assignments (user_id, role_id, scope_type, scope_id)
       SELECT user_id, role_id, 'company', $2 FROM user_role_assignments WHERE scope_type = 'company' AND scope_id = $1`,
      [a.w.foreignCompanyId, other.foreignCompanyId],
    );
    await refused(subscribe(other, { referralCode: a.code }), 422, 'REFERRAL_CODE_OWN');
    // Refused as a whole: the plan was not given either.
    expect((await owner.query('SELECT 1 FROM subscriptions WHERE company_id = $1', [other.foreignCompanyId])).rowCount).toBe(0);
  });
});

describe('the platform\'s staff', () => {
  it('see every referral with totals, and can refuse a reward that still waits', async () => {
    const a = await referrer();
    const friend = await newWorld();
    const sub = await ok<SubscriptionDetail>(subscribe(friend, { start: 'bill_now', referralCode: a.code }));
    const found = await ok<ReferralListResponse>(call(finance, 'get', `/admin/referrals?search=${a.code}`));
    expect(found).toMatchObject({ total: 1, data: [{ code: a.code, status: 'joined', referrer: { type: 'company', id: a.w.foreignCompanyId }, friend: { type: 'company', id: friend.foreignCompanyId } }] });
    expect(found.totals.joined).toBeGreaterThan(0);
    expect((await ok<ReferralListResponse>(call(finance, 'get', `/admin/referrals?search=${a.code}&status=earned`))).total).toBe(0);

    const id = found.data[0]!.id;
    expect((await call(platformAdmin, 'post', `/admin/referrals/${id}/decline`, { reason: 'Not genuine' })).status).toBe(403);
    expect(await ok<ReferralView>(call(finance, 'post', `/admin/referrals/${id}/decline`, { reason: 'Not genuine' }))).toMatchObject({ status: 'declined', declineReason: 'Not genuine' });
    await refused(call(finance, 'post', `/admin/referrals/${id}/decline`, { reason: 'Again' }), 409, 'REFERRAL_STATE_INVALID');
    await pay(sub.invoices[0]!);
    expect((await page(a.w.business)).balance).toBe('0.00');
  });

  it('change the rules with a guard against lost updates, and nobody else can', async () => {
    const now = await rules({ referrerReward: '750.50' });
    expect(now.referrerReward).toBe('750.50');
    await refused(call(finance, 'put', '/admin/referrals/settings', { ...now, version: now.version - 1 }), 409, 'REFERRAL_SETTINGS_VERSION_CONFLICT');
    expect((await call(finance, 'put', '/admin/referrals/settings', { ...now, enabled: true, referrerReward: '0' })).status).toBe(400);
    expect((await call(platformAdmin, 'put', '/admin/referrals/settings', now)).status).toBe(403);
    const w = await newWorld();
    await refused(call(w.partner, 'get', '/admin/referrals'), 403, 'TENANCY_SCOPE_FORBIDDEN');
    await refused(call(w.partner, 'put', '/admin/referrals/settings', now), 403, 'TENANCY_SCOPE_FORBIDDEN');
    expect((await call(w.business, 'get', '/admin/referrals')).status).toBe(403);
  });

  it('get the code with a demo request from the website, and a wrong one never blocks the visitor', async () => {
    const { code } = await referrer();
    const send = (email: string, referralCode: string) =>
      request(app.server).post('/api/v1/public/website-leads').send({ name: 'Visitor', email, audience: 'business', consent: true, consentVersion: '2026-12', referralCode });
    expect((await send(`good-${run}@example.com`, code)).status).toBe(201);
    expect((await send(`bad-${run}@example.com`, "'; drop table")).status).toBe(201);
    const { rows } = await owner.query('SELECT referral_code FROM website_leads WHERE email LIKE $1 ORDER BY email', [`%-${run}@example.com`]);
    expect(rows).toEqual([{ referral_code: null }, { referral_code: code }]);
    await owner.query('DELETE FROM website_leads WHERE email LIKE $1', [`%-${run}@example.com`]);
  });
});

describe('the database', () => {
  it('shows referral rows to platform scope only, and never lets credit be changed or deleted', async () => {
    await referrer();
    const client = await pool.connect();
    try {
      for (const table of ['referral_settings', 'referral_codes', 'referrals', 'referral_credits']) {
        expect((await client.query(`SELECT 1 FROM ${table}`)).rowCount, table).toBe(0);
        await expect(client.query(`DELETE FROM ${table}`), table).rejects.toThrow('permission denied');
      }
      await expect(client.query('UPDATE referral_credits SET amount = 1')).rejects.toThrow('permission denied');
    } finally {
      client.release();
    }
  });
});
