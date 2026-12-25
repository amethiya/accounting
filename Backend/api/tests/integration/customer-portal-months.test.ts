import type { CustomerLoginSecret, FirmMonthListView, MonthView, PortalMonthsView, PortalUploadResponse, PracticeMonthListResponse } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import type { Client, Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { TEST_STORAGE } from './helpers/files-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * The monthly paper list: the firm says what it needs, "Alpha" and "Beta" see what is missing and say when it is all
 * there, and reminders go out until then. "staff" works on Alpha only; "other" is another firm.
 */
type Who = 'owner' | 'staff' | 'other' | 'customer';
type Key = 'alpha' | 'beta' | 'foreign';

let app: FastifyInstance;
let db: Client;
let pool: Pool;
let firmId: string;
let otherFirmId: string;
const tokens = {} as Record<Who, string>;
const ids = {} as Record<Who, string>;
const company = {} as Record<Key, string>;

const monthsBack = (n: number): string => {
  const now = new Date(Date.now() + 5.5 * 3_600_000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, 1)).toISOString().slice(0, 7);
};
const [THIS, LAST, BEFORE] = [monthsBack(0), monthsBack(1), monthsBack(2)];
const plusDays = (date: string, n: number): string => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);

const reasonOf = (res: request.Response): string | undefined => (res.body as { error?: { reason?: string } }).error?.reason;
const inCompany = (who: Who, method: 'get' | 'post' | 'put', path: string, key: Key = 'alpha') =>
  request(app.server)[method](`/api/v1/portal${path}`).set('Authorization', `Bearer ${tokens[who]}`).set('X-Company-Id', company[key]);
const atFirm = (who: Who, method: 'get' | 'post' | 'put', path: string) =>
  request(app.server)[method](`/api/v1/practice/portal${path}`).set('Authorization', `Bearer ${tokens[who]}`).set('X-Scope', `ca_firm:${who === 'other' ? otherFirmId : firmId}`);

async function view(who: Who = 'customer', key: Key = 'alpha'): Promise<PortalMonthsView> {
  const res = await inCompany(who, 'get', '/months', key);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as PortalMonthsView;
}
const month = (v: PortalMonthsView, period: string): MonthView => v.months.find((m) => m.period === period)!;
const states = (m: MonthView): Record<string, string> => Object.fromEntries(m.items.map((i) => [i.kind, i.state]));
const mark = (who: Who, body: object, key: Key = 'alpha') => inCompany(who, 'post', '/months/mark', key).send(body);
async function send(kind: string, period: string): Promise<string> {
  const bytes = Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(200)]);
  const res = await inCompany('customer', 'post', '/uploads').field('kind', kind).field('period', period).attach('file', bytes, { filename: 'a.pdf', contentType: 'application/pdf' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as PortalUploadResponse).files[0]!.id;
}
const saveFirmList = (body: object, who: Who = 'owner') => atFirm(who, 'put', '/month-list').send({ enabled: true, kinds: ['sales_bill', 'purchase_bill', 'bank_statement'], dueDay: 5, startMonth: BEFORE, ...body });

beforeAll(async () => {
  const pg = (await import('pg')).default;
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  pool = new pg.Pool({ connectionString: process.env['DATABASE_URL'], max: 2 });
  const own = await createForeignFixtures(db, 'months');
  const other = await createForeignFixtures(db, 'months-other');
  firmId = own.foreignCaFirmId;
  otherFirmId = other.foreignCaFirmId;
  const emails: Partial<Record<Who, string>> = {};
  for (const [who, role, scopeId] of [['owner', 'ca-owner', firmId], ['staff', 'ca-staff', firmId], ['other', 'ca-owner', otherFirmId]] as const) {
    const u = await createScopedUser(db, { tag: `months-${who}`, roleSlug: role, scopeType: 'ca_firm', scopeId });
    ids[who] = u.userId;
    emails[who] = u.email;
  }
  for (const [key, name, firm] of [['alpha', 'Alpha Traders', own], ['beta', 'Beta Stores', own], ['foreign', 'Foreign Client', other]] as const) {
    company[key] = (await db.query<{ id: string }>(`INSERT INTO companies (name, partner_id, ca_firm_id, state_code) VALUES ($1, $2, $3, '27') RETURNING id`, [name, firm.foreignPartnerId, firm.foreignCaFirmId])).rows[0]!.id;
    const e = await db.query<{ id: string }>(`INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id, assigned_at) VALUES ($1, $2, $3, $4) RETURNING id`, [firm.foreignCaFirmId, company[key], firm.foreignPartnerId, key === 'beta' ? `${LAST}-10` : `${BEFORE}-10`]);
    if (key === 'alpha') await db.query(`INSERT INTO ca_firm_client_staff (engagement_id, ca_firm_id, company_id, user_id) VALUES ($1, $2, $3, $4)`, [e.rows[0]!.id, firmId, company.alpha, ids.staff]);
  }
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  const login = (body: object) => request(app.server).post('/api/v1/auth/login').send(body);
  for (const [who, email] of Object.entries(emails) as [Who, string][]) tokens[who] = ((await login({ email, password: FIXTURE_PASSWORD })).body as { accessToken: string }).accessToken;

  const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  const made = (await atFirm('owner', 'post', `/customers/${company.alpha}/logins`).send({ fullName: 'Ravi Shah', loginId: phone })).body as CustomerLoginSecret;
  const first = await login({ email: phone, password: made.password, newPassword: 'my-own-password-1' });
  tokens.customer = (first.body as { accessToken: string }).accessToken;
  ids.customer = (first.body as { user: { id: string } }).user.id;
}, 60_000);

afterAll(async () => {
  await app.close();
  await pool.end();
  await db.end();
  rmSync(TEST_STORAGE, { recursive: true, force: true });
});

describe('what the firm asks for', () => {
  it('asks nothing until the firm turns the list on', async () => {
    expect(await view()).toMatchObject({ on: false, months: [], can: { mark: true, askAgain: false, changeList: false } });
    const list = (await atFirm('owner', 'get', '/month-list')).body as FirmMonthListView;
    expect(list).toMatchObject({ enabled: false, kinds: ['sales_bill', 'purchase_bill', 'bank_statement'], dueDay: 5, canChange: true, different: 0 });
  });

  it('checks the list, and lets only those who may change it do so', async () => {
    for (const bad of [{ kinds: [] }, { kinds: ['sales_bill', 'sales_bill'] }, { kinds: ['other'] }, { dueDay: 0 }, { dueDay: 31 }, { startMonth: '2026-13' }]) expect((await saveFirmList(bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await saveFirmList({}, 'staff')).status).toBe(403);
    expect((await saveFirmList({})).status).toBe(200);
    expect(((await atFirm('other', 'get', '/month-list')).body as FirmMonthListView).enabled).toBe(false);
  });

  it('shows each customer every month from the first one, with its last date', async () => {
    const v = await view();
    expect(v.on).toBe(true);
    expect(v.months.map((m) => m.period)).toEqual([THIS, LAST, BEFORE]);
    expect(month(v, LAST).dueOn).toBe(`${THIS}-05`);
    expect(states(month(v, THIS))).toEqual({ sales_bill: 'missing', purchase_bill: 'missing', bank_statement: 'missing' });
    expect(month(v, THIS).state).toBe('open');
    expect(month(v, BEFORE).state).toBe('late');
    // Beta became a customer a month later, and is not asked for the time before.
    expect((await view('owner', 'beta')).months.map((m) => m.period)).toEqual([THIS, LAST]);
  });
});

describe('sending and marking', () => {
  it('counts papers, and is complete only when somebody says so for every kind', async () => {
    const paper = await send('sales_bill', BEFORE);
    await send('sales_bill', BEFORE);
    expect(month(await view(), BEFORE).items.find((i) => i.kind === 'sales_bill')).toMatchObject({ state: 'sent', papers: 2 });
    // A paper that was removed or was not usable is not a paper that is there.
    await inCompany('staff', 'post', '/uploads/status').send({ ids: [paper], status: 'resend', reason: 'Too dark to read' });
    expect(month(await view(), BEFORE).items.find((i) => i.kind === 'sales_bill')!.papers).toBe(1);

    expect(reasonOf(await mark('customer', { state: 'all', period: BEFORE, kind: 'bank_statement' }))).toBe('PORTAL_MONTH_NOTHING_SENT');
    expect(reasonOf(await mark('customer', { state: 'all', period: BEFORE, kind: 'expense' }))).toBe('PORTAL_MONTH_NOT_ASKED');
    expect(reasonOf(await mark('customer', { state: 'none', period: monthsBack(3), kind: 'sales_bill' }))).toBe('PORTAL_MONTH_NOT_ASKED');

    await mark('customer', { state: 'all', period: BEFORE, kind: 'sales_bill' });
    await mark('customer', { state: 'none', period: BEFORE, kind: 'purchase_bill' });
    const res = await mark('staff', { state: 'all', period: BEFORE, kind: 'bank_statement' }); // handed over at the office
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const done = month(await view(), BEFORE);
    expect(done.state).toBe('complete');
    expect(done.items.find((i) => i.kind === 'sales_bill')!.markedByName).toBe('Ravi Shah');
  });

  it('opens a month again when the accountant misses something, until new papers come', async () => {
    expect(reasonOf(await mark('customer', { state: 'again', period: BEFORE, kind: 'sales_bill', note: 'Bill 12 is missing' }))).toBe('PORTAL_LIST_PRACTICE_ONLY');
    expect((await mark('staff', { state: 'again', period: BEFORE, kind: 'sales_bill', note: '' })).status).toBe(400);
    expect((await mark('staff', { state: 'again', period: BEFORE, kind: 'sales_bill', note: 'Bill 12 is missing' })).status).toBe(200);
    const m = month(await view(), BEFORE);
    expect(m.state).toBe('late');
    expect(m.items.find((i) => i.kind === 'sales_bill')).toMatchObject({ state: 'again', note: 'Bill 12 is missing' });
    await mark('customer', { state: 'all', period: BEFORE, kind: 'sales_bill' });
    expect(month(await view(), BEFORE).state).toBe('complete');
    await mark('customer', { state: 'open', period: BEFORE, kind: 'sales_bill' });
    expect(states(month(await view(), BEFORE))['sales_bill']).toBe('sent');
    await mark('customer', { state: 'all', period: BEFORE, kind: 'sales_bill' });

    const log = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM audit_log WHERE company_id = $1 AND entity_type = 'paper_month'`, [company.alpha]);
    expect(log.rows[0]!.n).toBeGreaterThanOrEqual(6);
  });

  it('ends "that is all" when the only paper is asked for again, until a new one is marked', async () => {
    const line = async () => month(await view(), THIS).items.find((i) => i.kind === 'purchase_bill')!;
    const paper = await send('purchase_bill', THIS);
    await mark('customer', { state: 'all', period: THIS, kind: 'purchase_bill' });
    expect((await line()).state).toBe('all');
    await inCompany('staff', 'post', '/uploads/status').send({ ids: [paper], status: 'resend', reason: 'Too dark to read' });
    expect(await line()).toMatchObject({ state: 'missing', papers: 0 });
    // The new paper is there, but nobody has said again that it is the last one.
    await send('purchase_bill', THIS);
    expect(await line()).toMatchObject({ state: 'sent', papers: 1 });
    await mark('customer', { state: 'all', period: THIS, kind: 'purchase_bill' });
    expect((await line()).state).toBe('all');
    await mark('customer', { state: 'open', period: THIS, kind: 'purchase_bill' });
  });

  it('keeps other companies and other firms out', async () => {
    expect((await inCompany('customer', 'get', '/months', 'beta')).status).toBe(403);
    expect((await inCompany('staff', 'get', '/months', 'beta')).status).toBe(403);
    expect((await inCompany('other', 'post', '/months/mark')).status).toBe(403);
  });
});

describe("the firm's table", () => {
  const table = async (who: Who, query: string) => {
    const res = await atFirm(who, 'get', `/months?${query}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as PracticeMonthListResponse;
  };
  it('shows who is complete, late, or not asked, and only the customers a person works on', async () => {
    const all = await table('owner', `period=${BEFORE}`);
    expect(all.data.map((r) => [r.company.name, r.state])).toEqual(expect.arrayContaining([['Alpha Traders', 'complete'], ['Beta Stores', 'off']]));
    expect(all.totals).toMatchObject({ complete: 1, off: all.data.length - 1, open: 0, late: 0 });
    expect((await table('owner', `period=${BEFORE}&state=complete`)).data.map((r) => r.company.name)).toEqual(['Alpha Traders']);
    expect((await table('owner', `period=${BEFORE}&search=beta`)).data.map((r) => r.company.name)).toEqual(['Beta Stores']);
    expect((await table('staff', `period=${BEFORE}`)).data.map((r) => r.company.name)).toEqual(['Alpha Traders']);
    expect((await table('other', `period=${BEFORE}`)).data.some((r) => r.company.id === company.alpha)).toBe(false);
    // The table and the customer's own screen must agree.
    const mine = month(await view(), BEFORE);
    expect(all.data.find((r) => r.company.id === company.alpha)).toMatchObject({ dueOn: mine.dueOn, items: mine.items.map(({ kind, state, papers }) => ({ kind, state, papers })) });
  });

  it('gives one customer a list of their own, or none', async () => {
    const own = (body: object, who: Who = 'owner') => inCompany(who, 'put', '/month-list', 'beta').send(body);
    expect((await own({ mode: 'own', kinds: ['bank_statement'], dueDay: 20, startMonth: BEFORE })).status).toBe(200);
    const beta = await view('owner', 'beta');
    expect(beta.list).toEqual({ mode: 'own', kinds: ['bank_statement'], dueDay: 20, startMonth: BEFORE });
    expect(beta.months.map((m) => m.period)).toEqual([THIS, LAST, BEFORE]); // asked for by name, so also from before it came
    expect((await table('owner', `period=${BEFORE}&search=beta`)).data[0]).toMatchObject({ items: [{ kind: 'bank_statement', state: 'missing', papers: 0 }], dueOn: `${LAST}-20` });
    expect(((await atFirm('owner', 'get', '/month-list')).body as FirmMonthListView).different).toBe(1);

    await own({ mode: 'off' });
    expect(await view('owner', 'beta')).toMatchObject({ on: false, months: [] });
    expect((await table('owner', `period=${LAST}&search=beta`)).data[0]).toMatchObject({ state: 'off', items: [], dueOn: null });
    await own({ mode: 'firm' });
    expect((await view('owner', 'beta')).months).toHaveLength(2);
    expect(reasonOf(await inCompany('customer', 'put', '/month-list').send({ mode: 'off' }))).toMatch(/RBAC|PRACTICE_ONLY/);
  });
});

describe('reminders', () => {
  const told = async (kind: string, key: Key = 'alpha') =>
    (await db.query<{ user_id: string }>(`SELECT user_id FROM notifications WHERE kind = $1 AND (company_id = $2 OR ca_firm_id = $3) ORDER BY created_at`, [kind, company[key], firmId])).rows.map((r) => r.user_id);

  it('comes three days before, on the day, every third day for a month, then weekly', async () => {
    const { isReminderDay } = await import('../../src/modules/customer-portal/customer-portal.months.service.js');
    const days = Array.from({ length: 61 }, (_, i) => i - 10).filter((n) => isReminderDay('2026-12-05', plusDays('2026-12-05', n)));
    expect(days).toEqual([-3, 0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 35, 42, 49]);
  });

  it('reminds a customer until the month is complete, and tells the firm who is late', async () => {
    const { runJob } = await import('../../src/modules/notifications/notifications.service.js');
    const scan = (day: string) => runJob(pool, { kind: 'due_scan' }, new Date(`${day}T03:00:00Z`));
    const due = month(await view(), LAST).dueOn;
    await scan(due);
    expect(await told('months_due')).toEqual([ids.customer]);
    await scan(due); // a second run on the same day says nothing new
    expect(await told('months_due')).toEqual([ids.customer]);
    await scan(plusDays(due, 1));
    expect(await told('months_late')).toEqual([]);
    await scan(plusDays(due, 3));
    expect(await told('months_late')).toEqual([ids.customer]);
    expect(await told('practice_months_late')).toContain(ids.owner);

    for (const kind of ['sales_bill', 'purchase_bill', 'bank_statement']) await mark('customer', { state: 'none', period: LAST, kind });
    await scan(plusDays(due, 6));
    expect(await told('months_late')).toEqual([ids.customer]);
  }, 30_000);

  it('sends a reminder now, only to customers who are not complete', async () => {
    const remind = (who: Who, body: object) => atFirm(who, 'post', '/months/remind').send(body);
    expect((await remind('owner', { period: LAST, companyIds: [company.alpha, company.beta] })).body).toEqual({ reminded: 1 });
    expect((await remind('staff', { period: LAST, companyIds: [company.beta] })).status).toBeGreaterThanOrEqual(400);
    expect((await remind('owner', { period: LAST, companyIds: [company.foreign] })).status).toBeGreaterThanOrEqual(400);
  });
});
