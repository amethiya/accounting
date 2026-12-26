import { tdsDepositDueDate, tdsLateInterest } from '@books/shared';
import type { TdsDueView, TickerItem, TickerView } from '@books/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';
import { todayIst } from '../../src/modules/notifications/notifications.dates.js';

/** T-6708 and T-6709: what tax is waiting, on the dashboard card and in the ticker. */
let h: Harness;
let c: TestCompany;
let cash: string;
let supplier: string;
const today = todayIst();
const taxYear = Number(today.slice(5, 7)) >= 4 ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1;
/** The first day of the tax year: its deposit day has long passed. Held to the day the new Act began. */
const old = `${taxYear}-04-01`;

const record = (deductionDate: string, base: string) =>
  c.ok(c.post('/tds/entries', { clientRef: randomUUID(), kind: 'tds', partyId: supplier, sectionCode: '1027', sourceType: 'manual', deductionDate, base, post: true }));
const due = async (): Promise<TdsDueView> => c.ok(c.get('/tds/due'));
const ticker = async (): Promise<TickerView> => c.ok(c.get('/dashboard/ticker'));
const find = (view: TickerView, key: string): TickerItem | undefined => view.items.find((i) => i.key === key);

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['ticker']);
  cash = await c.ledgerId('Cash');
  supplier = (await c.ok(c.post('/masters/parties', { name: 'Law firm', partyType: 'supplier', stateCode: '27', pan: 'AAAFL1234C' }))).id;
}, 60_000);
afterAll(() => h.close());

describe('TDS and TCS waiting to be paid', () => {
  it('says nothing is waiting in a new company', async () => {
    const view = await due();
    expect(view.kinds.map((k) => [k.kind, k.owed, k.payBy, k.toRecord])).toEqual([['tds', '0.00', null, 0], ['tcs', '0.00', null, 0]]);
    expect(view.kinds[0]!.returnDueOn >= today).toBe(true);
    expect(find(await ticker(), 'tdsDue')).toBeUndefined();
  });

  it('adds up what is unpaid, and works out the late part with its interest', async () => {
    const first = (await record(old, '100000')).entry;
    await record(today, '50000');
    const late = tdsDepositDueDate(old.slice(0, 7)) < today;
    const tds = (await due()).kinds[0]!;
    expect(tds).toMatchObject({ owed: '15000.00', payBy: tdsDepositDueDate(old.slice(0, 7)), lateTax: late ? '10000.00' : '0.00', interest: late ? tdsLateInterest('10000', old, today) : '0.00' });
    expect(find(await ticker(), 'tdsDue')).toMatchObject({ amount: '15000.00', date: tds.payBy, ...(late ? { state: 'late' } : {}) });

    await c.ok(c.post('/tds/deposits', { clientRef: randomUUID(), kind: 'tds', entryIds: [first.id], depositDate: today, bankLedgerId: cash, interest: '0', fee: '0', post: true }));
    expect((await due()).kinds[0]).toMatchObject({ owed: '5000.00', payBy: tdsDepositDueDate(today.slice(0, 7)), lateTax: '0.00', interest: '0.00' });
  });

  it('is not for a person without the TDS permission', async () => {
    const seller = await h.as('sales-user');
    expect((await seller.get('/tds/due')).status).toBe(403);
  });
});

describe('the ticker', () => {
  it('shows the same cash as the dashboard, and money customers are late with', async () => {
    const customer = (await c.ok(c.post('/masters/parties', { name: 'Late payer', partyType: 'customer', stateCode: '27' }))).id;
    const itemId = await c.item('Repair', { itemType: 'service', hsnCode: undefined, sacCode: '998719' });
    await c.ok(c.post('/sales/invoices', { date: old, dueDate: old, customerId: customer, lines: [{ itemId, quantity: '1', rate: '1000' }], post: true, confirmed: true }));
    const view = await ticker();
    expect(view.enabled).toBe(true);
    const tile = (await c.ok(c.get('/dashboard/business/summary'))).cashBank;
    expect(find(view, 'cash')!.amount).toBe(tile.cash.side === 'cr' ? `-${tile.cash.amount}` : tile.cash.amount);
    // Tax was paid out of an empty cash box, so cash is below zero and shown as a problem.
    expect(find(view, 'cash')!.state).toBe('late');
    expect(find(view, 'overdueReceivables')).toMatchObject({ amount: '1180.00', count: 1, state: 'late' });
    expect(find(view, 'overduePayables')).toBeUndefined();
  });

  it('reads nothing when it is off, which is how a company starts', async () => {
    const other = await h.company([]);
    expect(await other.ok(other.get('/dashboard/ticker'))).toEqual({ enabled: false, items: [] });
  });
});
