import { BUSINESS_CHART_KEYS, DEFAULT_DASHBOARD_LAYOUT, PRACTICE_CHART_KEYS } from '@books/shared';
import type { DashboardChart, DashboardLayoutView } from '@books/shared';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { startHarness, type Harness, type Reply, type TestCompany } from './helpers/specialist.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';

/** T-2731 and T-2732: the dashboard charts agree with the books, hide what a role may not see, and each person keeps their own choice of cards. */
let h: Harness;
let db: Client;
let co: TestCompany;
let today: string;
let lastYear: string;
let fyStart: string;
const party = {} as Record<'asha' | 'ravi' | 'mill', string>;

const signIn = async (email: string): Promise<string> => (await request(h.app.server).post('/api/v1/auth/login').send({ email, password: FIXTURE_PASSWORD })).body.accessToken as string;
const call = async (token: string, method: 'get' | 'put', path: string, headers: Record<string, string> = {}, body?: object): Promise<Reply> => {
  const req = request(h.app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set(headers);
  const res = await (body ? req.send(body) : req);
  return { status: res.status, body: res.body };
};
const chart = async (key: string, query = ''): Promise<DashboardChart> => (await co.ok(co.get(`/dashboard/business/charts/${key}${query}`))).chart;
/** The row of a chart as `{ series: value }`. */
const at = (c: DashboardChart, id: string) => Object.fromEntries(c.series.map((s, i) => [s, c.rows.find((r) => r.id === id)?.values[i]]));

beforeAll(async () => {
  h = await startHarness();
  const pg = (await import('pg')).default;
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  const { rows } = await db.query<{ today: string; last: string }>(`SELECT d::text AS today, (d - interval '1 year')::date::text AS last FROM (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS d) x`);
  today = rows[0]!.today;
  lastYear = rows[0]!.last;
  fyStart = `${Number(today.slice(0, 4)) - (today.slice(5, 7) < '04' ? 1 : 0)}-04-01`;

  co = await h.company([]);
  const post = { post: true, confirmed: true };
  const add = async (name: string, partyType: string, stateCode: string, more = {}) =>
    (await co.ok(co.post('/masters/parties', { name, partyType, stateCode, creditDays: 0, ...more }))).id as string;
  party.asha = await add('Asha Stores', 'customer', '27');
  party.ravi = await add('Ravi Traders', 'customer', '29');
  party.mill = await add('Cotton Mill', 'supplier', '27', { gstin: '27AABCP1234Q1Z7', registrationType: 'regular' });
  const itemId = await co.item('Repair work', { itemType: 'service', hsnCode: undefined, sacCode: '998719' });
  const lines = (rate: string) => [{ itemId, quantity: '1', rate }];
  const sell = (customerId: string, date: string, rate: string, more = {}) => co.ok(co.post('/sales/invoices', { date, customerId, lines: lines(rate), ...post, ...more }));

  await sell(party.asha, today, '1000');
  await sell(party.ravi, today, '3000');
  await sell(party.asha, lastYear, '500', { dueDate: lastYear });
  await co.ok(co.post('/purchase/bills', { date: today, supplierId: party.mill, supplierBillNumber: 'M-1', lines: lines('400'), ...post }));

  const [bankGroup] = await co.sql<{ id: string }>(`SELECT id FROM ledger_groups WHERE company_id = $1 AND name = 'Bank Accounts'`, [co.id]);
  const cash = await co.ledgerId('Cash');
  const bank = (await co.ok(co.post('/masters/ledgers', { name: 'City Bank', groupId: bankGroup!.id }))).id as string;
  const receive = (instrument: string, ledgerId: string, amount: string) =>
    co.ok(co.post('/banking/receipts', { date: today, cashBankLedgerId: ledgerId, counterparty: { kind: 'party', partyId: party.ravi }, amount, instrument, ...post }));
  await receive('upi', bank, '700');
  await receive('cash', cash, '200');
  await co.ok(co.post('/banking/payments', { date: today, cashBankLedgerId: bank, counterparty: { kind: 'party', partyId: party.mill }, amount: '150', instrument: 'bank_transfer', ...post }));
  // Own money moved from one account to the other: neither money in nor money out.
  await co.ok(co.post('/banking/contras', { date: today, fromLedgerId: cash, toLedgerId: bank, amount: '100', instrument: 'cash', ...post }));
}, 90_000);

afterAll(async () => {
  await db.end();
  await h.close();
});

describe('charts of one company', () => {
  const month = () => today.slice(0, 7);

  it('puts this year beside last year, and leaves months still to come without a figure', async () => {
    const c = await chart('salesVsLastYear');
    expect(c.rows).toHaveLength(12);
    expect(at(c, month())).toEqual({ thisYear: '4000.00', lastYear: '500.00' });
    for (const r of c.rows) expect(r.values[0] === null).toBe(r.id > month());
  });

  it('shows the profit the profit and loss report shows', async () => {
    const report = await co.ok(co.get(`/reports/profit-and-loss?dateFrom=${fyStart}&dateTo=${today}`));
    const c = await chart('profitByMonth');
    expect(at(c, month())).toEqual({ income: '4000.00', costs: '400.00', profit: '3600.00' });
    expect(report.netProfit[0]).toBe('3600.00');
  });

  it('counts money from outside only, not money moved between own accounts', async () => {
    expect(at(await chart('moneyInOut'), month())).toEqual({ moneyIn: '900.00', moneyOut: '150.00' });
  });

  it('splits money due into late and the coming weeks, and says who is late', async () => {
    const c = await chart('moneyDue');
    expect(c.rows.map((r) => r.id).slice(0, 2)).toEqual(['overdue', today]);
    expect(c.rows).toHaveLength(7);
    expect(at(c, 'overdue')).toMatchObject({ toReceive: '590.00' });
    const late = await chart('slowPayers');
    expect(late.rows).toEqual([{ id: party.asha, name: 'Asha Stores', values: ['590.00'] }]);
  });

  it('shows the lowest balance of each week of the cash plan, and the limit once there is one', async () => {
    const regular = await co.ok(co.post('/cash-plan/items', { name: 'Rent', direction: 'out', amount: '10000', repeat: 'once', startsOn: today, endsOn: null }));
    const plan = await co.ok(co.get('/cash-plan'));
    const c = await chart('cashPlan');
    expect(c.series).toEqual(['lowestBalance']);
    expect(c.rows).toHaveLength(plan.weeks.length);
    expect(Math.min(...c.rows.map((r) => Number(r.values[0])))).toBe(Number(plan.lowest.balance));
    await co.ok(co.put('/cash-plan/settings', { minBalance: '500', customerDelayDays: 0, warn: false, version: 0 }));
    expect(at(await chart('cashPlan'), today)).toMatchObject({ limit: '500.00' });
    await co.ok(co.post(`/cash-plan/items/${regular.id}/remove`, { version: regular.version }));
  });

  it('ranks customers by the chosen period, GST included, beside the period before', async () => {
    expect((await chart('topCustomers', '?period=thisFy')).rows).toEqual([
      { id: party.ravi, name: 'Ravi Traders', values: ['3540.00', '0.00'] },
      { id: party.asha, name: 'Asha Stores', values: ['1180.00', '590.00'] },
    ]);
    expect((await chart('topCustomers', '?period=lastFy')).rows).toEqual([{ id: party.asha, name: 'Asha Stores', values: ['590.00', '0.00'] }]);
  });

  it('adds up tax, states and ways to pay', async () => {
    expect(at(await chart('gstByMonth'), month())).toEqual({ charged: '720.00', paid: '72.00' });
    expect((await chart('salesByState')).rows.map((r) => [r.id, r.values[0]])).toEqual([['29', '3000.00'], ['27', '1000.00']]);
    expect((await chart('paymentModes')).rows.map((r) => [r.id, r.values[0]])).toEqual([['upi', '700.00'], ['cash', '200.00']]);
  });

  it('leaves out the stock chart when the company keeps no stock', async () => {
    expect((await chart('stockValue')).rows).toEqual([]);
    const { version } = await co.ok(co.get('/settings'));
    await co.ok(co.put('/settings/features', { expectedVersion: version, features: [{ key: 'inventory', enabled: false }] }));
    expect(await chart('stockValue')).toBeNull();
  });

  it('refuses an unknown chart or period, and a company that is not theirs', async () => {
    expect((await co.get('/dashboard/business/charts/everything')).status).toBe(400);
    expect((await co.get('/dashboard/business/charts/topCustomers?period=always')).status).toBe(400);
    const owner = await createScopedUser(db, { tag: `charts-x-${Date.now()}`, roleSlug: 'business-owner', scopeType: 'company', scopeId: (await createForeignFixtures(db, `charts-x-${Date.now()}`)).foreignCompanyId });
    expect((await call(await signIn(owner.email), 'get', '/dashboard/business/charts/topCustomers', { 'X-Company-Id': co.id })).status).toBe(403);
  });

  it('gives a role without the report no chart, and no error', async () => {
    const operator = await createScopedUser(db, { tag: `charts-op-${Date.now()}`, roleSlug: 'store-user', scopeType: 'company', scopeId: co.id });
    const token = await signIn(operator.email);
    for (const key of BUSINESS_CHART_KEYS.filter((k) => k !== 'stockValue')) {
      const res = await call(token, 'get', `/dashboard/business/charts/${key}`, { 'X-Company-Id': co.id });
      expect([key, res.status, res.body]).toEqual([key, 200, { chart: null }]);
    }
  });
});

describe('charts of an accounting firm', () => {
  let firmId: string;
  const tokens = {} as Record<'owner' | 'staff', string>;
  const get = (who: 'owner' | 'staff', key: string) => call(tokens[who], 'get', `/practice/dashboard/charts/${key}`, { 'X-Scope': `ca_firm:${firmId}` });

  beforeAll(async () => {
    const tag = `charts-firm-${Date.now()}`;
    const fx = await createForeignFixtures(db, tag);
    firmId = fx.foreignCaFirmId;
    const owner = await createScopedUser(db, { tag: `${tag}-o`, roleSlug: 'ca-owner', scopeType: 'ca_firm', scopeId: firmId });
    const staff = await createScopedUser(db, { tag: `${tag}-s`, roleSlug: 'ca-staff', scopeType: 'ca_firm', scopeId: firmId });
    tokens.owner = await signIn(owner.email);
    tokens.staff = await signIn(staff.email);
    const task = (seq: number, days: number, assignee: string | null) =>
      db.query(`INSERT INTO firm_tasks (ca_firm_id, seq, title, due_on, assignee_id, created_by) VALUES ($1, $2, 'Work', $3::date + $4::int, $5, $6)`, [firmId, seq, today, days, assignee, owner.userId]);
    await task(1, -3, staff.userId);
    await task(2, 0, staff.userId);
    await task(3, 8, owner.userId);
    await task(4, 9, null);
    await task(5, 90, null);
  });

  it('puts open work into late and the coming weeks', async () => {
    const rows = (await get('owner', 'workDue')).body.chart.rows as DashboardChart['rows'];
    expect(rows.map((r) => r.values[0])).toEqual(['1', '1', '2', '0', '0', '0', '0']);
  });

  it('shows the owner who has the work, and a staff member no colleagues\' work', async () => {
    const chartOf = (await get('owner', 'workByPerson')).body.chart as DashboardChart;
    const byId = Object.fromEntries(chartOf.rows.map((r) => [r.id === 'unassigned' ? r.id : 'person', r.values]));
    expect(byId['unassigned']).toEqual(['2', '0']);
    expect(chartOf.rows.map((r) => r.values)).toContainEqual(['1', '1']);
    expect((await get('staff', 'workByPerson')).body).toEqual({ chart: null });
    expect((await get('staff', 'workDue')).body.chart.rows.map((r: { values: string[] }) => r.values[0])).toEqual(['1', '1', '0', '0', '0', '0', '0']);
  });

  it('answers every chart for a firm with no clients, and only for someone acting as the firm', async () => {
    for (const key of PRACTICE_CHART_KEYS) expect((await get('owner', key)).status, key).toBe(200);
    const outsider = await createScopedUser(db, { tag: `charts-out-${Date.now()}`, roleSlug: 'business-owner', scopeType: 'company', scopeId: co.id });
    expect((await call(await signIn(outsider.email), 'get', '/practice/dashboard/charts/workDue', { 'X-Scope': `ca_firm:${firmId}` })).status).toBe(403);
    expect((await get('owner', 'topCustomers')).status).toBe(400);
  });
});

describe('each person\'s choice of cards', () => {
  const tokens: string[] = [];
  const read = async (token: string, dashboard = 'business') => (await call(token, 'get', `/dashboard/layouts/${dashboard}`)).body as DashboardLayoutView;
  const save = (token: string, widgets: object[], dashboard = 'business') => call(token, 'put', `/dashboard/layouts/${dashboard}`, {}, { widgets });

  beforeAll(async () => {
    for (const n of [1, 2]) tokens.push(await signIn((await createScopedUser(db, { tag: `cards-${n}-${Date.now()}`, roleSlug: 'business-owner', scopeType: 'company', scopeId: co.id })).email));
  });

  it('starts with the standard dashboard, and keeps one person\'s choice away from the other', async () => {
    const [one, two] = tokens as [string, string];
    expect(await read(one)).toEqual({ widgets: DEFAULT_DASHBOARD_LAYOUT.business, isStandard: true });
    expect((await save(one, [{ key: 'stockValue', shown: true }, { key: 'trend', shown: false }])).status).toBe(200);
    const mine = await read(one);
    expect(mine.isStandard).toBe(false);
    expect(mine.widgets.slice(0, 2)).toEqual([{ key: 'stockValue', shown: true }, { key: 'trend', shown: false }]);
    expect(mine.widgets.map((w) => w.key).sort()).toEqual(DEFAULT_DASHBOARD_LAYOUT.business.map((w) => w.key).sort());
    expect((await read(two)).isStandard).toBe(true);
    expect((await read(one, 'practice')).isStandard).toBe(true);
  });

  it('drops doubles and cards of the other dashboard, refuses unknown ones, and goes back to standard', async () => {
    const one = tokens[0]!;
    const saved = (await save(one, [{ key: 'trend', shown: true }, { key: 'trend', shown: false }, { key: 'workDue', shown: true }])).body as DashboardLayoutView;
    expect(saved.widgets.filter((w) => w.key === 'trend')).toEqual([{ key: 'trend', shown: true }]);
    expect(saved.widgets.map((w) => w.key)).not.toContain('workDue');
    expect((await save(one, [{ key: 'weather', shown: true }])).status).toBe(400);
    expect((await call(one, 'get', '/dashboard/layouts/kitchen')).status).toBe(400);
    expect((await save(one, [])).body).toEqual({ widgets: DEFAULT_DASHBOARD_LAYOUT.business, isStandard: true });
  });

  it('needs a sign-in', async () => {
    expect((await request(h.app.server).get('/api/v1/dashboard/layouts/business')).status).toBe(401);
  });
});
