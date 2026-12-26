import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

/** T-6801: a trading account for each line of business. */
let h: Harness;
let c: TestCompany;
let [grain, cloth, sofa, customer, supplier] = ['', '', '', '', ''];
let food: { id: string; version: number };
let textile: { id: string; version: number };
const range = 'dateFrom=2025-04-01&dateTo=2026-03-31';
const report = () => c.ok(c.get(`/trading-accounts/report?${range}`));
const column = (r: { columns: { name: string | null }[] }, name: string | null) => r.columns.find((x) => x.name === name);

async function document(path: string, body: object): Promise<void> {
  await c.ok(c.post(path, { ...body, post: true, confirmed: true }));
}
const party = async (name: string, partyType: string) => (await c.ok(c.post('/masters/parties', { name, partyType, stateCode: '27' }))).id as string;

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['trading_accounts', 'inventory']);
  grain = await c.item('Rice', { openingStock: '10', openingStockRate: '100' });
  cloth = await c.item('Shirt cloth', { openingStock: '5', openingStockRate: '200' });
  sofa = await c.item('Sofa');
  customer = await party('Asha Stores', 'customer');
  supplier = await party('Mills', 'supplier');
}, 60_000);
afterAll(() => h.close());

describe('trading accounts', () => {
  it('is closed while the feature is off', async () => {
    const off = await h.company([]);
    expect((await off.get('/trading-accounts')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
  });

  it('adds lines, keeps names apart and refuses an old copy', async () => {
    food = await c.ok(c.post('/trading-accounts', { name: 'Food' }));
    textile = await c.ok(c.post('/trading-accounts', { name: 'Textile' }));
    expect((await c.post('/trading-accounts', { name: 'food' })).body.error.reason).toBe('MODULE_NAME_TAKEN');
    textile = await c.ok(c.put(`/trading-accounts/${textile.id}`, { name: 'Cloth', status: 'active', version: textile.version }));
    expect((await c.put(`/trading-accounts/${textile.id}`, { name: 'X', status: 'active', version: 1 })).body.error.reason).toBe('MODULE_VERSION_CONFLICT');
  });

  it('gives items to a line, moves them and takes them off', async () => {
    await c.ok(c.put('/trading-accounts/items', { ids: [grain, cloth], accountId: food.id }));
    await c.ok(c.put('/trading-accounts/items', { ids: [cloth, sofa], accountId: textile.id }));
    await c.ok(c.put('/trading-accounts/items', { ids: [sofa], accountId: null }));
    const none = await c.ok(c.get('/trading-accounts/items?account=none'));
    expect(none.data.map((i: { name: string }) => i.name)).toEqual(['Sofa']);
    const own = await c.ok(c.get(`/trading-accounts/items?account=${food.id}`));
    expect(own.data).toMatchObject([{ name: 'Rice', account: { name: 'Food' } }]);
    expect((await c.put('/trading-accounts/items', { ids: ['00000000-0000-4000-8000-000000000001'], accountId: food.id })).body.error.fieldIssues).toHaveProperty('ids');
    expect((await c.ok(c.get('/trading-accounts'))).data).toMatchObject([{ name: 'Cloth', itemCount: 1 }, { name: 'Food', itemCount: 1 }]);
  });

  it('splits sales, purchases and stock, and always adds up to the profit and loss account', async () => {
    const bill = (itemId: string, quantity: string, rate: string) => ({ itemId, quantity, rate });
    await document('/purchase/bills', { supplierId: supplier, date: '2025-05-01', supplierBillNumber: 'M-1', supplierBillDate: '2025-05-01', lines: [bill(grain, '10', '110'), bill(cloth, '4', '210')] });
    await document('/sales/invoices', { customerId: customer, date: '2025-05-10', lines: [bill(grain, '8', '150'), bill(cloth, '2', '300')] });
    const r = await report();
    expect(column(r, 'Food')).toMatchObject({ amounts: { openingStock: '1000.00', purchases: '1100.00', sales: '1200.00' } });
    expect(column(r, 'Cloth')).toMatchObject({ amounts: { openingStock: '1000.00', purchases: '840.00', sales: '600.00' } });
    expect(column(r, null)).toBeUndefined();
    const pnl = await c.ok(c.get(`/reports/profit-and-loss?${range}`));
    expect(r.total.grossProfit).toBe(pnl.grossProfit[0]);
    const sum = r.columns.reduce((s: number, x: { grossProfit: string }) => s + Number(x.grossProfit), 0);
    expect(sum.toFixed(2)).toBe(r.total.grossProfit);
  });

  it('shows what no line has in a column of its own, and gives a whole ledger to one line', async () => {
    await document('/sales/invoices', { customerId: customer, date: '2025-05-12', lines: [{ itemId: sofa, quantity: '1', rate: '5000' }] });
    expect(column(await report(), null)).toMatchObject({ amounts: { sales: '5000.00', purchases: '0.00' } });

    const groups = await c.sql<{ id: string }>(`SELECT id FROM ledger_groups WHERE company_id = $1 AND system_key = 'direct_expenses'`, [c.id]);
    const wages = await c.ok(c.post('/masters/ledgers', { name: 'Tailoring wages', groupId: groups[0]!.id }));
    const cash = await c.ledgerId('Cash');
    await c.ok(c.post('/accounting/vouchers', { type: 'payment', date: '2025-06-01', narration: 'Wages', lines: [{ ledgerId: wages.id, debit: '300', credit: '0' }, { ledgerId: cash, debit: '0', credit: '300' }], post: true }));
    const ledgers = (await c.ok(c.get('/trading-accounts/ledgers'))).data;
    expect(ledgers).toContainEqual({ id: wages.id, name: 'Tailoring wages', section: 'directExpenses', account: null });
    expect(ledgers.some((l: { name: string }) => l.name === 'Cash')).toBe(false);
    expect((await c.put('/trading-accounts/ledgers', { ids: [cash], accountId: textile.id })).body.error.fieldIssues).toHaveProperty('ids');
    await c.ok(c.put('/trading-accounts/ledgers', { ids: [wages.id, await c.ledgerId('Sales')], accountId: textile.id }));
    const r = await report();
    expect(column(r, 'Cloth')).toMatchObject({ amounts: { directExpenses: '300.00', sales: '6800.00' } });
    expect(column(r, 'Food')).toMatchObject({ amounts: { sales: '0.00' }, percent: null });
    expect(column(r, null)).toBeUndefined();
  });

  it('refuses a line that is switched off, and dates across two years', async () => {
    const off = await c.ok(c.put(`/trading-accounts/${food.id}`, { name: 'Food', status: 'inactive', version: food.version }));
    expect(off.status).toBe('inactive');
    expect((await c.put('/trading-accounts/items', { ids: [sofa], accountId: food.id })).body.error.fieldIssues).toEqual({ accountId: [{ code: 'INACTIVE' }] });
    // It still holds figures, so it stays in the report.
    expect(column(await report(), 'Food')).toBeDefined();
    expect((await c.get('/trading-accounts/report?dateFrom=2025-04-01&dateTo=2026-04-30')).body.error.reason).toBe('ACCOUNTING_RANGE_SPANS_FY');
  });

  it('hides the profit from a data-entry role', async () => {
    const owner = await h.as('business-owner');
    const flag = async (enabled: boolean) => c.ok(owner.put('/settings/features', { expectedVersion: (await owner.get('/settings')).body.version, features: [{ key: 'trading_accounts', enabled }, { key: 'share_accounts', enabled }] }));
    await flag(true);
    try {
      const clerk = await h.as('data-entry-operator');
      expect((await clerk.get('/trading-accounts')).status).toBe(200);
      expect((await clerk.get(`/trading-accounts/report?${range}`)).body.error.reason).toBe('RBAC_PERMISSION_MISSING');
      expect((await clerk.get('/shares/gains')).body.error.reason).toBe('RBAC_PERMISSION_MISSING');
      expect((await clerk.get('/shares/holdings')).body.totals).toMatchObject({ value: null, gain: null });
    } finally {
      await flag(false);
    }
  });
});
