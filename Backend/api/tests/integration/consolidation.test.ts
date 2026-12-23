// Side effect first: points the environment at the seeded scratch database.
import './helpers/live-env.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startLiveApi, type LiveApi } from './helpers/live-api.js';

/** T-5303: company groups, combined statements and adjustments, through the real API. */
describe('group reports', () => {
  let api: LiveApi;
  let A = '';
  let other: { id: string; name: string };
  let group: { id: string; version: number };
  const run = `G${Date.now().toString(36)}`;
  type Method = 'get' | 'post' | 'put' | 'delete';
  const owner = (method: Method, path: string, body?: object) => api.call('ca-owner', A, method, path, body);
  const PNL = 'kind=profit_and_loss&dateFrom=2026-04-01&dateTo=2027-03-31';
  const report = (q: string) => owner('get', `/company-groups/${group.id}/report?${q}`);
  const cents = (v: string) => Math.round(Number(v) * 100);
  const adjustment = (over: object = {}) => ({
    date: '2026-12-15', description: 'Sales from one company to the other',
    lines: [{ accountKey: 'sales_accounts', debit: '250.00', credit: '0.00' }, { accountKey: 'purchase_accounts', debit: '0.00', credit: '250.00' }], ...over,
  });

  beforeAll(async () => {
    api = await startLiveApi();
    A = await api.companyId('Demo Company A');
    const options = await owner('get', '/company-groups/company-options');
    expect(options.status).toBe(200);
    other = options.body.companies.find((c: { id: string }) => c.id !== A);
    expect(other).toBeTruthy();
    const made = await owner('post', '/company-groups', { name: `Group ${run}`, companyIds: [A, other.id] });
    expect(made.status).toBe(201);
    group = made.body;
  }, 60_000);
  afterAll(async () => {
    if (!api) return;
    await api.sql('DELETE FROM company_groups WHERE name LIKE $1', [`%${run}%`]);
    await api.close();
  });

  it('shows the group with its companies, to its creator only', async () => {
    const mine = await owner('get', '/company-groups');
    expect(mine.body.groups.find((g: { id: string }) => g.id === group.id).companies.map((c: { name: string }) => c.name)).toEqual(['Demo Company A', other.name]);
    const theirs = await api.call('business-owner', A, 'get', '/company-groups');
    expect(theirs.body.groups.some((g: { id: string }) => g.id === group.id)).toBe(false);
    for (const [method, path, body] of [['get', `/report?${PNL}`], ['get', '/adjustments'], ['post', '/adjustments', adjustment()], ['delete', '']] as const) {
      expect((await api.call('business-owner', A, method, `/company-groups/${group.id}${path}`, body)).reason).toBe('GROUP_NOT_FOUND');
    }
  });

  it('refuses a company the person cannot open, one company twice, and a name already used', async () => {
    const post = (user: string, name: string, companyIds: string[]) => api.call(user, A, 'post', '/company-groups', { name, companyIds });
    expect((await post('business-owner', `X ${run}`, [A, other.id])).reason).toBe('GROUP_COMPANY_FORBIDDEN');
    expect((await post('ca-owner', `X ${run}`, [A, A])).reason).toBe('GROUP_COMPANY_REPEATED');
    expect((await post('ca-owner', `group ${run}`, [A, other.id])).reason).toBe('GROUP_NAME_TAKEN');
    expect((await post('ca-owner', `X ${run}`, [A])).status).toBe(400);
  });

  it('offers only companies where the person may see full reports', async () => {
    const res = await api.call('business-owner', A, 'get', '/company-groups/company-options');
    expect(res.body.companies.map((c: { name: string }) => c.name)).toEqual(['Demo Company A']);
  });

  it('adds up each company\'s own profit and loss', async () => {
    const res = await report(PNL);
    expect(res.status).toBe(200);
    const net = res.body.results.find((r: { key: string }) => r.key === 'net_profit');
    const single = await Promise.all([A, other.id].map((c) => api.call('ca-owner', c, 'get', '/reports/profit-and-loss?dateFrom=2026-04-01&dateTo=2027-03-31&columns=total')));
    single.forEach((s, i) => {
      expect(s.status).toBe(200);
      expect(net.amounts[i]).toBe(s.body.netProfit[0]);
    });
    expect(cents(net.total)).toBe(cents(net.amounts[0]) + cents(net.amounts[1]));
  });

  it.each(['balance_sheet', 'trial_balance'])('gives a %s that balances', async (kind) => {
    const res = await report(`kind=${kind}&dateFrom=2026-04-01&dateTo=2026-12-31`);
    expect(res.status).toBe(200);
    expect(res.body.balanced).toBe(true);
    expect(res.body.sections[0].rows.length).toBeGreaterThan(0);
  });

  it.each([
    ['unequal sides', { lines: [{ accountKey: 'sales_accounts', debit: '2.00', credit: '0.00' }, { accountKey: 'purchase_accounts', debit: '0.00', credit: '1.00' }] }, 'GROUP_ADJUSTMENT_UNBALANCED'],
    ['an unknown account group', { lines: [{ accountKey: 'nope', debit: '1.00', credit: '0.00' }, { accountKey: 'purchase_accounts', debit: '0.00', credit: '1.00' }] }, 'GROUP_ADJUSTMENT_LINE_INVALID'],
    ['an empty line', { lines: [{ accountKey: 'sales_accounts', debit: '0.00', credit: '0.00' }, { accountKey: 'purchase_accounts', debit: '0.00', credit: '0.00' }] }, 'GROUP_ADJUSTMENT_LINE_INVALID'],
  ])('refuses an adjustment with %s', async (_what, over, reason) => {
    expect((await owner('post', `/company-groups/${group.id}/adjustments`, adjustment(over))).reason).toBe(reason);
  });

  it('takes trade between the companies out of both sides, from the adjustment date and in that year only', async () => {
    const before = await report(PNL);
    const added = await owner('post', `/company-groups/${group.id}/adjustments`, adjustment());
    expect(added.status).toBe(201);
    const after = await report(PNL);
    const total = (r: typeof before, key: string) => cents(r.body.sections.find((s: { key: string }) => s.key === key).total.total);
    expect(total(after, 'direct_income')).toBe(total(before, 'direct_income') - 25000);
    expect(total(after, 'direct_expense')).toBe(total(before, 'direct_expense') - 25000);
    expect(after.body.results).toEqual(before.body.results);
    expect((await report('kind=profit_and_loss&dateFrom=2026-04-01&dateTo=2026-12-14')).body.adjustmentCount).toBe(0);
    expect((await report('kind=balance_sheet&dateFrom=2027-04-01&dateTo=2027-04-30')).body.adjustmentCount).toBe(0);
    const removed = await owner('delete', `/company-groups/${group.id}/adjustments/${added.body.adjustments[0].id}`);
    expect(removed.body.adjustments).toEqual([]);
  });

  it('moves the profit on the balance sheet when an adjustment changes it, and still balances', async () => {
    const q = 'kind=balance_sheet&dateFrom=2026-04-01&dateTo=2026-12-31';
    const before = await report(q);
    await owner('post', `/company-groups/${group.id}/adjustments`, adjustment({
      lines: [{ accountKey: 'sales_accounts', debit: '40.00', credit: '0.00' }, { accountKey: 'sundry_debtors', debit: '0.00', credit: '40.00' }],
    }));
    const after = await report(q);
    expect(after.body.balanced).toBe(true);
    const profit = (r: typeof before) => r.body.sections[0].rows.find((x: { key: string }) => x.key === 'pnl-current');
    expect(profit(after).adjustment).toBe('-40.00');
    expect(cents(after.body.sections[1].total.total)).toBe(cents(before.body.sections[1].total.total) - 4000);
    expect((await report('kind=trial_balance&dateFrom=2026-04-01&dateTo=2026-12-31')).body.balanced).toBe(true);
  });

  it('writes nothing into any company\'s books', async () => {
    const [row] = await api.sql<{ n: string }>("SELECT count(*) AS n FROM vouchers WHERE narration = 'Sales from one company to the other'");
    expect(row!.n).toBe('0');
  });

  it('refuses companies whose financial years start in different months', async () => {
    // Accounting settings can never be deleted, so this company is made once and reused; only its link to the firm is added and removed.
    const name = 'Group Reports January Company';
    let [january] = await api.sql<{ id: string }>('SELECT id FROM companies WHERE name = $1', [name]);
    if (!january) {
      [january] = await api.sql<{ id: string }>('INSERT INTO companies (name, financial_year_start_month) VALUES ($1, 1) RETURNING id', [name]);
      await api.sql("INSERT INTO accounting_settings (company_id, books_start_date) VALUES ($1, '2026-01-01')", [january!.id]);
    }
    await api.sql(
      'INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id) SELECT ca_firm_id, $1, partner_id FROM ca_firm_clients WHERE company_id = $2 AND ca_firm_id = (SELECT ca_firm_id FROM companies WHERE id = $2)',
      [january!.id, A],
    );
    try {
      expect((await owner('post', '/company-groups', { name: `Y ${run}`, companyIds: [A, january!.id] })).reason).toBe('GROUP_YEAR_DIFFERS');
    } finally {
      await api.sql('DELETE FROM ca_firm_clients WHERE company_id = $1', [january!.id]);
    }
  });

  it('stops the report and hides the name once the person loses access to a company', async () => {
    const [g] = await api.sql<{ id: string }>('INSERT INTO company_groups (owner_user_id, name) SELECT id, $1 FROM users WHERE email = $2 RETURNING id', [`Lost ${run}`, 'demo-business-owner@demo.booksERP.test']);
    await api.sql('INSERT INTO company_group_members (group_id, company_id, position) VALUES ($1, $2, 1), ($1, $3, 2)', [g!.id, A, other.id]);
    const list = await api.call('business-owner', A, 'get', '/company-groups');
    expect(list.body.groups.find((x: { id: string }) => x.id === g!.id).companies[1].name).toBeNull();
    expect((await api.call('business-owner', A, 'get', `/company-groups/${g!.id}/report?${PNL}`)).reason).toBe('GROUP_COMPANY_FORBIDDEN');
  });

  it('gives nothing to a role without full reports', async () => {
    expect((await api.call('sales-user', A, 'get', '/company-groups/company-options')).body.companies).toEqual([]);
    expect((await api.call('sales-user', A, 'post', '/company-groups', { name: `S ${run}`, companyIds: [A, other.id] })).reason).toBe('GROUP_COMPANY_FORBIDDEN');
  });

  it('saves a change once per version and leaves a trail without the other company\'s name', async () => {
    const body = { name: `Group ${run} two`, companyIds: [other.id, A], expectedVersion: group.version };
    expect((await owner('put', `/company-groups/${group.id}`, body)).body.companies[0].id).toBe(other.id);
    expect((await owner('put', `/company-groups/${group.id}`, body)).reason).toBe('GROUP_VERSION_CONFLICT');
    expect((await owner('delete', `/company-groups/${group.id}`)).status).toBe(204);
    const trail = await api.sql<{ action: string; summary: object }>('SELECT action, summary FROM audit_log WHERE entity_id::text = $1', [group.id]);
    expect(trail.map((t) => t.action)).toEqual(expect.arrayContaining(['company_group.created', 'company_group.updated', 'company_group.deleted', 'company_group.adjustment_created']));
    expect(JSON.stringify(trail)).not.toContain(other.name);
  });
});
