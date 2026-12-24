// Side effect first: points the environment at the seeded scratch database.
import './helpers/live-env.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startLiveApi, type LiveApi } from './helpers/live-api.js';

/** T-5302: cost centres, budgets and budget against actual, on company A, whose accounting firm posts directly. Every run uses its own names and cost centre. */
describe('budgets and cost centres', () => {
  let api: LiveApi;
  let A = '';
  let centre: { id: string; version: number };
  let budget: { id: string; version: number };
  const run = `T${Date.now().toString(36)}`;
  const id: Record<string, string> = {};
  const owner = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => api.call('ca-owner', A, method, path, body);
  const flat = (amount: string) => Array.from({ length: 12 }, () => amount);
  const body = (over: object = {}) => ({
    name: `Plan ${run}`, yearStart: '2026-04-01', costCentreId: centre.id,
    lines: [{ ledgerId: id['Audit Fees'], amounts: flat('1000.00') }, { ledgerId: id['Sales'], amounts: flat('5000.00') }], ...over,
  });
  const journal = (lines: { ledger: string; debit?: string; credit?: string; costCentreId?: string }[], date = '2026-12-10') => ({
    type: 'journal', date, narration: 'budgets test', post: true,
    lines: lines.map((l) => ({ ledgerId: id[l.ledger], debit: l.debit ?? '0.00', credit: l.credit ?? '0.00', ...(l.costCentreId ? { costCentreId: l.costCentreId } : {}) })),
  });

  beforeAll(async () => {
    api = await startLiveApi();
    A = await api.companyId('Demo Company A');
    for (const l of await api.sql<{ id: string; name: string }>('SELECT id, name FROM ledgers WHERE company_id = $1', [A])) id[l.name] = l.id;
    expect(id['Audit Fees'] && id['Sales'] && id['Bank Charges']).toBeTruthy();
    const made = await owner('post', '/masters/cost-centres', { name: `Branch ${run}`, code: run });
    expect(made.status).toBe(201);
    centre = made.body;
  });
  afterAll(async () => {
    if (!api) return;
    await api.sql('DELETE FROM budgets WHERE company_id = $1', [A]);
    await api.close();
  });

  it('refuses a second cost centre with the same name', async () => {
    expect((await owner('post', '/masters/cost-centres', { name: `branch ${run}`, code: null })).reason).toBe('MASTERS_COST_CENTRE_NAME_TAKEN');
  });

  it('saves a budget and shows its totals', async () => {
    const res = await owner('post', '/budgets', body());
    expect(res.status).toBe(201);
    budget = res.body;
    expect(res.body).toMatchObject({ income: '60000.00', expense: '12000.00', yearLabel: '2026-27', costCentre: { name: `Branch ${run}` } });
    expect(res.body.months[0]).toBe('2026-04-01');
    expect(res.body.months[11]).toBe('2027-03-01');
  });

  it.each([
    ['a year that does not start with the financial year', { name: 'x', yearStart: '2026-01-01' }, 'BUDGET_YEAR_INVALID'],
    ['the same name twice in a year', {}, 'BUDGET_NAME_TAKEN'],
    ['another company or an unknown cost centre', { name: 'y', costCentreId: '00000000-0000-4000-8000-000000000001' }, 'ACCOUNTING_COST_CENTRE_INVALID'],
  ])('refuses %s', async (_what, over, reason) => {
    expect((await owner('post', '/budgets', body(over))).reason).toBe(reason);
  });

  it('refuses a balance sheet ledger and a repeated ledger', async () => {
    const line = { ledgerId: id['Audit Fees'], amounts: flat('1.00') };
    expect((await owner('post', '/budgets', body({ name: 'z', lines: [line, line] }))).reason).toBe('BUDGET_LEDGER_INVALID');
    expect((await owner('post', '/budgets', body({ name: 'z', lines: [{ ...line, ledgerId: id['Cash'] ?? id['Cash in Hand'] }] }))).reason).toBe('BUDGET_LEDGER_INVALID');
  });

  it('compares the budget with what was posted for that cost centre only', async () => {
    const tag = { costCentreId: centre.id };
    const posted = await owner('post', '/accounting/vouchers', journal([
      { ledger: 'Audit Fees', debit: '1500.00', ...tag }, { ledger: 'Bank Charges', debit: '200.00', ...tag }, { ledger: 'Sales', credit: '1700.00', ...tag },
    ]));
    expect(posted.status).toBe(201);
    expect((await owner('post', '/accounting/vouchers', journal([{ ledger: 'Audit Fees', debit: '99.00' }, { ledger: 'Sales', credit: '99.00' }]))).status).toBe(201);

    const res = await owner('get', `/budgets/${budget.id}/report?from=2026-12-01&to=2026-12-01`);
    expect(res.status).toBe(200);
    const row = (name: string) => res.body.rows.find((r: { ledger: { name: string } }) => r.ledger.name === name);
    expect(row('Audit Fees')).toMatchObject({ budget: '1000.00', actual: '1500.00', variance: '-500.00', usedPercent: '150.0', budgeted: true });
    expect(row('Bank Charges')).toMatchObject({ budget: '0.00', actual: '200.00', usedPercent: null, budgeted: false });
    expect(row('Sales')).toMatchObject({ actual: '1700.00', variance: '-3300.00', usedPercent: '34.0' });
    expect(res.body.expense).toMatchObject({ budget: '1000.00', actual: '1700.00' });
    expect(res.body.months).toHaveLength(1);
  });

  it('tags only the expense line of an expense, never the money side', async () => {
    const [category] = (await owner('get', '/masters/expense-categories?pageSize=1&status=active')).body.data;
    const res = await owner('post', '/expenses', {
      date: '2026-11-05', paymentMode: 'paid', paidFromLedgerId: id['Cash'], costCentreId: centre.id, post: true, confirmed: true,
      lines: [{ categoryId: category.id, amount: '250.00' }],
    });
    expect(res.status).toBe(201);
    const expense = res.body.expense ?? res.body;
    expect(expense.costCentre).toMatchObject({ id: centre.id });
    const lines = await api.sql<{ debit: string; cost_centre_id: string | null }>(
      'SELECT l.debit::text AS debit, l.cost_centre_id FROM voucher_lines l JOIN vouchers v ON v.id = l.voucher_id WHERE v.source_id = $1 ORDER BY l.debit DESC',
      [expense.id],
    );
    expect(lines.map((l) => l.cost_centre_id)).toEqual([centre.id, null]);
  });

  it('refuses report months outside the year', async () => {
    expect((await owner('get', `/budgets/${budget.id}/report?from=2027-04-01&to=2027-04-01`)).reason).toBe('BUDGET_RANGE_INVALID');
  });

  it('sums each cost centre, with untagged postings last', async () => {
    const res = await owner('get', '/budgets/cost-centre-summary?dateFrom=2026-12-01&dateTo=2026-12-31');
    expect(res.status).toBe(200);
    expect(res.body.rows.find((r: { costCentre: { id: string } | null }) => r.costCentre?.id === centre.id)).toMatchObject({ income: '1700.00', expense: '1700.00', net: '0.00' });
    expect(res.body.rows.at(-1).costCentre).toBeNull();
  });

  it('keeps a stale edit out, then saves and deletes', async () => {
    expect((await owner('put', `/budgets/${budget.id}`, { ...body(), expectedVersion: 99 })).reason).toBe('BUDGET_VERSION_CONFLICT');
    const saved = await owner('put', `/budgets/${budget.id}`, { ...body({ lines: [{ ledgerId: id['Audit Fees'], amounts: flat('10.00') }] }), expectedVersion: budget.version });
    expect(saved.body).toMatchObject({ income: '0.00', expense: '120.00', version: budget.version + 1 });
    expect((await owner('delete', `/budgets/${budget.id}`)).status).toBe(204);
    expect((await owner('get', `/budgets/${budget.id}`)).reason).toBe('BUDGET_NOT_FOUND');
    const trail = await api.sql<{ action: string }>("SELECT action FROM audit_log WHERE entity_id = $1::text ORDER BY action", [budget.id]);
    expect(trail.map((t) => t.action)).toEqual(['budget.created', 'budget.deleted', 'budget.updated']);
  });

  it('an inactive cost centre takes no new postings, but a tagged entry can still be reversed', async () => {
    const tag = { costCentreId: centre.id };
    const entry = journal([{ ledger: 'Audit Fees', debit: '5.00', ...tag }, { ledger: 'Bank Charges', credit: '5.00' }]);
    const posted = await owner('post', '/accounting/vouchers', entry);
    const voucher = posted.body.voucher ?? posted.body;
    const off = await owner('patch', `/masters/cost-centres/${centre.id}/status`, { status: 'inactive', version: centre.version, expectedVersion: centre.version });
    expect(off.status).toBe(200);
    expect((await owner('post', '/accounting/vouchers', entry)).reason).toBe('ACCOUNTING_COST_CENTRE_INVALID');
    const reversed = await owner('post', `/accounting/vouchers/${voucher.id}/reverse`, { date: '2026-12-11', reason: 'test', expectedVersion: voucher.version });
    expect(reversed.status).toBeLessThan(300);
  });

  it('keeps out people without the permission and other companies', async () => {
    expect((await api.call('sales-user', A, 'get', '/budgets')).status).toBe(403);
    expect((await api.call('auditor', A, 'get', '/budgets')).status).toBe(200);
    expect((await api.call('auditor', A, 'post', '/budgets', body())).status).toBe(403);
    expect((await api.call('d-owner', A, 'get', '/budgets')).status).toBeGreaterThanOrEqual(400);
  });
});
