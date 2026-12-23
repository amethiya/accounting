import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type Reply, type TestCompany } from './helpers/specialist.js';
import { addDays, todayIst } from '../../src/modules/notifications/notifications.dates.js';

let h: Harness;
let c: TestCompany;
let item: string;
const today = todayIst();
const day = (n: number) => addDays(today, n);
const plan = () => c.ok(c.get('/cash-plan'));
const fields = (r: Reply) => Object.keys(r.body.error.fieldIssues);
const party = async (name: string, partyType: string) => (await c.ok(c.post('/masters/parties', { name, partyType, stateCode: '27' }))).id as string;
const post = async (kind: 'sales/invoices' | 'purchase/bills', body: object) => {
  const { document } = await c.ok(c.post(`/${kind}`, { lines: [{ itemId: item, quantity: '1', rate: '1000' }], ...body }));
  await c.ok(c.post(`/${kind}/${document.id}/post`, { expectedVersion: document.version, confirmed: true }));
};

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['loans', 'recurring_expenses']);
  item = await c.item('Fan');
}, 60_000);
afterAll(() => h.close());

describe('cash in the next 90 days', () => {
  it('starts with a flat line and no warning', async () => {
    const p = await plan();
    expect(p).toMatchObject({ today, until: day(89), opening: '0.00', closing: '0.00', totalIn: '0.00', totalOut: '0.00', firstBelow: null, entries: [], settings: { minBalance: '0.00', customerDelayDays: 0, warn: false, version: 0 } });
    expect(p.days).toHaveLength(90);
    expect(p.weeks).toHaveLength(13);
  });

  it('adds what customers owe, bills, loan instalments and regular items', async () => {
    const cash = await c.ledgerId('Cash');
    const [group] = await c.sql<{ id: string }>(`SELECT id FROM ledger_groups WHERE company_id = $1 AND system_key = 'capital_account'`, [c.id]);
    const capital = (await c.ok(c.post('/masters/ledgers', { name: 'Owner capital', groupId: group!.id }))).id;
    await c.ok(c.post('/accounting/vouchers', { type: 'receipt', date: day(-1), post: true, lines: [{ ledgerId: cash, debit: '10000.00', credit: '0.00' }, { ledgerId: capital, debit: '0.00', credit: '10000.00' }] }));
    const [buyer, seller] = [await party('Buyer', 'customer'), await party('Seller', 'supplier')];
    await post('sales/invoices', { date: day(-30), dueDate: day(10), customerId: buyer });
    await post('sales/invoices', { date: day(-30), dueDate: day(-5), customerId: buyer });
    await post('purchase/bills', { date: day(-30), dueDate: day(-3), supplierId: seller, supplierBillNumber: 'S-1', supplierBillDate: day(-30) });
    await post('purchase/bills', { date: day(-5), dueDate: day(200), supplierId: seller, supplierBillNumber: 'S-2', supplierBillDate: day(-5) });
    await c.ok(c.post('/loans', { name: 'Van loan', kind: 'business', principal: '3000', annualRate: '0', months: 3, startDate: day(-10), firstDueDate: day(20) }));
    await c.ok(c.post('/loans', { name: 'House loan', kind: 'personal', principal: '3000', annualRate: '0', months: 3, startDate: day(-10), firstDueDate: day(20) }));
    await c.ok(c.post('/cash-plan/items', { name: 'Advance tax', direction: 'out', amount: '9000', repeat: 'once', startsOn: day(15) }));

    const p = await plan();
    expect(p.opening).toBe('10000.00');
    expect(p.entries.map((e: { date: string; kind: string; amount: string; late: boolean }) => [e.date, e.kind, e.amount, e.late]).slice(0, 4)).toEqual([
      [today, 'bill', '1000.00', true],
      [day(10), 'customer', '1180.00', false],
      [day(15), 'planned', '9000.00', false],
      [day(20), 'loan', '1000.00', false],
    ]);
    expect(p.entries.filter((e: { kind: string }) => e.kind === 'loan')).toHaveLength(3);
    expect(p).toMatchObject({ lateFromCustomers: { count: 1, amount: '1180.00' }, totalIn: '1180.00', totalOut: '13000.00', closing: '-1820.00' });
    expect(p.firstBelow.date).toBe(p.entries[4].date);
    expect(p.lowest.balance).toBe('-1820.00');
  });

  it('counts a recurring expense on the days still to come', async () => {
    const cash = await c.ledgerId('Cash');
    const [category] = await c.sql<{ id: string }>(`SELECT id FROM expense_categories WHERE company_id = $1 AND status = 'active' LIMIT 1`, [c.id]);
    const before = await plan();
    const made = await c.post('/expenses/recurring', {
      name: 'Internet',
      template: { paymentMode: 'paid', paidFromLedgerId: cash, vendorName: 'Net Co', lines: [{ categoryId: category!.id, amount: '100.00' }] },
      schedule: { unit: 'week', every: 1, startDate: day(1) },
    });
    expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
    const p = await plan();
    const rows = p.entries.filter((e: { kind: string }) => e.kind === 'recurring');
    expect(rows).toHaveLength(13);
    expect(rows[0]).toMatchObject({ date: day(1), name: 'Internet' });
    expect(Number(before.closing) - Number(p.closing)).toBeCloseTo(13 * Number(rows[0].amount), 2);
  });

  it('expects customers later when told so, and warns under the chosen limit', async () => {
    const save = (over: object = {}) => c.put('/cash-plan/settings', { minBalance: '9500', customerDelayDays: 7, warn: true, version: 0, ...over });
    expect(fields(await save({ customerDelayDays: 91 }))).toEqual(['customerDelayDays']);
    expect(await c.ok(save())).toEqual({ minBalance: '9500.00', customerDelayDays: 7, warn: true, version: 1 });
    expect((await save()).body.error.reason).toBe('MODULE_VERSION_CONFLICT');
    const p = await plan();
    expect(p.entries.filter((e: { kind: string }) => e.kind === 'customer').map((e: { date: string }) => e.date)).toEqual([day(2), day(17)]);
    expect(p.lateFromCustomers.count).toBe(0);
    expect(p.firstBelow).toEqual({ date: today, balance: '9000.00' });
  });

  it('changes and removes a regular item', async () => {
    const body = { name: 'Rent', direction: 'out', amount: '500', repeat: 'month', startsOn: day(3), endsOn: null };
    expect(fields(await c.post('/cash-plan/items', { ...body, endsOn: day(1) }))).toEqual(['endsOn']);
    const rent = await c.ok(c.post('/cash-plan/items', body));
    expect(rent).toMatchObject({ nextOn: day(3), version: 1 });
    const changed = await c.ok(c.put(`/cash-plan/items/${rent.id}`, { ...body, amount: '600', version: 1 }));
    expect(changed).toMatchObject({ amount: '600.00', version: 2 });
    expect((await c.post(`/cash-plan/items/${rent.id}/remove`, { version: 1 })).body.error.reason).toBe('MODULE_VERSION_CONFLICT');
    const left = await c.ok(c.post(`/cash-plan/items/${rent.id}/remove`, { version: 2 }));
    expect(left.items.map((i: { name: string }) => i.name)).toEqual(['Advance tax']);
    expect((await c.put(`/cash-plan/items/${rent.id}`, { ...body, version: 3 })).status).toBe(404);
  });

  it('is closed to a role without the bank pages, and read-only to an auditor', async () => {
    expect((await (await h.as('sales-user')).get('/cash-plan')).body.error.reason).toBe('RBAC_PERMISSION_MISSING');
    const auditor = await h.as('auditor');
    expect((await auditor.get('/cash-plan')).status).toBe(200);
    expect((await auditor.put('/cash-plan/settings', { minBalance: '1', customerDelayDays: 0, warn: true, version: 0 })).body.error.reason).toBe('RBAC_PERMISSION_MISSING');
  });
});
