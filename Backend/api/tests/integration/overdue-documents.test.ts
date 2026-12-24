import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

/** T-6201: "overdue" means the same on the lists, the dashboard and the reports. Paid, and due today, is not overdue. */
let h: Harness;
let co: TestCompany;
const ids = {} as Record<'late' | 'half' | 'paid' | 'today' | 'later' | 'draft', string>;
const billIds = {} as Record<'late' | 'paid', string>;

const day = (days: number): string => {
  const now = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())}T00:00:00Z`);
  now.setUTCDate(now.getUTCDate() + days);
  return now.toISOString().slice(0, 10);
};
const listed = async (path: string): Promise<string[]> => (await co.ok(co.get(path))).data.map((d: { id: string }) => d.id).sort();

beforeAll(async () => {
  h = await startHarness();
  co = await h.company([]);
  const post = { post: true, confirmed: true };
  const itemId = await co.item('Repair work', { itemType: 'service', hsnCode: undefined, sacCode: '998719' });
  const lines = [{ itemId, quantity: '1', rate: '1000' }];
  const add = async (name: string, partyType: string) => (await co.ok(co.post('/masters/parties', { name, partyType, stateCode: '27' }))).id as string;
  const [customerId, supplierId, cash] = [await add('Asha Stores', 'customer'), await add('Cotton Mill', 'supplier'), await co.ledgerId('Cash')];
  const sell = async (dueInDays: number, more: object = post) =>
    (await co.ok(co.post('/sales/invoices', { date: day(-1), dueDate: day(dueInDays), customerId, lines, ...more })));
  const idOf = (made: { id?: string; document?: { id: string } }): string => made.document?.id ?? made.id ?? '';
  // Dated yesterday, so the ones due yesterday are late today.
  ids.late = idOf(await sell(-1));
  ids.half = idOf(await sell(-1));
  ids.paid = idOf(await sell(-1));
  ids.today = idOf(await sell(0));
  ids.later = idOf(await sell(5));
  ids.draft = idOf(await sell(-1, {}));
  const buy = async (n: string) => idOf(await co.ok(co.post('/purchase/bills', { date: day(-1), dueDate: day(-1), supplierId, supplierBillNumber: n, lines, ...post })));
  billIds.late = await buy('M-1');
  billIds.paid = await buy('M-2');

  const totalOf = async (path: string) => (await co.ok(co.get(path))).grandTotal as string;
  const settle = (path: string, partyId: string, targetType: string, targetId: string, amount: string) =>
    co.ok(co.post(path, { date: day(0), cashBankLedgerId: cash, instrument: 'cash', counterparty: { kind: 'party', partyId }, amount, allocations: [{ targetType, targetId, amount }], ...post }));
  await settle('/banking/receipts', customerId, 'sales_invoice', ids.paid, await totalOf(`/sales/invoices/${ids.paid}`));
  await settle('/banking/receipts', customerId, 'sales_invoice', ids.half, '200.00');
  await settle('/banking/payments', supplierId, 'purchase_bill', billIds.paid, await totalOf(`/purchase/bills/${billIds.paid}`));
}, 90_000);

afterAll(() => h.close());

describe('overdue documents', () => {
  it('lists invoices that are late and not fully paid', async () => {
    expect(await listed('/sales/invoices?overdue=true')).toEqual([ids.late, ids.half].sort());
  });

  it('lists bills that are late and not fully paid', async () => {
    expect(await listed('/purchase/bills?overdue=true')).toEqual([billIds.late]);
  });

  it('counts a document due today as not due yet', async () => {
    const { totals, data } = await co.ok(co.get('/reports/receivables?view=bill&pageSize=50'));
    const bucket = (id: string) => data.find((r: { targetId: string }) => r.targetId === id)?.bucket;
    expect([bucket(ids.today), bucket(ids.later), bucket(ids.late)]).toEqual(['not_due', 'not_due', 'd0_30']);

    const late = data.filter((r: { overdueDays: number }) => r.overdueDays > 0).reduce((sum: number, r: { balance: string }) => sum + Number(r.balance), 0);
    const summary = await co.ok(co.get('/dashboard/business/summary'));
    expect(Number(summary.receivables.overdue)).toBe(late);
    expect(Number(totals.total) - Number(totals.notDue)).toBe(late);
    const alerts = await co.ok(co.get('/dashboard/business/alerts'));
    expect(alerts.overdueReceivables).toMatchObject({ count: 2 });
    expect(Number(alerts.overdueReceivables.amount)).toBe(late);
  });
});
