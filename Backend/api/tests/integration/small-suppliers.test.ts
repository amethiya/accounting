import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';
import { addDays, todayIst } from '../../src/modules/notifications/notifications.dates.js';

let h: Harness;
let c: TestCompany;
let item: string;
const today = todayIst();
const ago = (days: number) => addDays(today, -days);

const party = async (name: string) => (await c.ok(c.post('/masters/parties', { name, partyType: 'supplier', stateCode: '27' }))).id as string;
const bill = async (supplierId: string, number: string, date: string): Promise<string> => {
  const { document } = await c.ok(
    c.post('/purchase/bills', { date, supplierId, supplierBillNumber: number, supplierBillDate: date, lines: [{ itemId: item, quantity: '1', rate: '1000' }] }),
  );
  await c.ok(c.post(`/purchase/bills/${document.id}/post`, { expectedVersion: document.version, confirmed: true }));
  return document.id;
};
const save = (id: string, over: object = {}) => c.put(`/small-suppliers/suppliers/${id}`, { size: 'micro', udyamNumber: 'UDYAM-MH-18-0012345', isTrader: false, agreedDays: null, checkedOn: today, version: 0, ...over });
const bills = async (query = '') => (await c.ok(c.get(`/small-suppliers/bills${query}`))).data;

let micro: string;
let small: string;
let trader: string;
let unasked: string;
let late: string;

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
  item = await c.item('Steel rod');
  [micro, small, trader, unasked] = [await party('Micro Metals'), await party('Small Springs'), await party('Trader Tools'), await party('Not Asked Nuts')];
  late = await bill(micro, 'MM-1', ago(20));
  await bill(micro, 'MM-2', ago(10));
  await bill(small, 'SS-1', ago(20));
  await bill(trader, 'TT-1', ago(60));
  await bill(unasked, 'NN-1', ago(60));
}, 120_000);
afterAll(() => h.close());

describe('small suppliers', () => {
  it('warns about nobody until a supplier is recorded, and counts who was not asked', async () => {
    expect(await c.ok(c.get('/small-suppliers/summary'))).toMatchObject({ late: { count: 0, amount: '0.00' }, soon: { count: 0 }, notAsked: 4, yearEnd: expect.stringMatching(/-03-31$/) });
    const list = await c.ok(c.get('/small-suppliers/suppliers?show=not_asked&search=nuts'));
    expect(list.data).toEqual([expect.objectContaining({ name: 'Not Asked Nuts', size: null, daysAllowed: null, version: 0 })]);
  });

  it('refuses a wrong registration number, a missing one and a future check', async () => {
    expect(Object.keys((await save(micro, { udyamNumber: 'MH-18-1' })).body.error.fieldIssues)).toEqual(['udyamNumber']);
    expect(Object.keys((await save(micro, { udyamNumber: null })).body.error.fieldIssues)).toEqual(['udyamNumber']);
    expect(Object.keys((await save(micro, { checkedOn: addDays(today, 1) })).body.error.fieldIssues)).toEqual(['checkedOn']);
    expect((await save('00000000-0000-4000-8000-000000000001')).body.error.reason).toBe('MODULE_RECORD_NOT_FOUND');
  });

  it('allows 15 days without an agreement, and never more than 45 with one', async () => {
    expect(await c.ok(save(micro, { udyamNumber: 'udyam-mh-18-0012345' }))).toMatchObject({ daysAllowed: 15, udyamNumber: 'UDYAM-MH-18-0012345', version: 1 });
    expect(await c.ok(save(small, { size: 'small', agreedDays: 60 }))).toMatchObject({ daysAllowed: 45, agreedDays: 60 });
    expect(await c.ok(save(trader, { isTrader: true }))).toMatchObject({ daysAllowed: null });
    expect((await save(micro)).body.error.reason).toBe('MODULE_VERSION_CONFLICT');
  });

  it('lists only their unpaid bills, the most urgent first', async () => {
    const rows = await bills();
    expect(rows.map((r: { number: string; daysLeft: number; state: string }) => [r.daysLeft, r.state])).toEqual([[-5, 'late'], [5, 'soon'], [25, 'later']]);
    expect(rows[0]).toMatchObject({ id: late, payBy: ago(5), balance: '1000.00', countedFrom: ago(20), acceptedOn: null, supplier: { name: 'Micro Metals' } });
    expect(await bills('?show=late')).toHaveLength(1);
    expect(await bills('?search=springs')).toHaveLength(1);
    expect(await c.ok(c.get('/small-suppliers/summary'))).toMatchObject({ late: { count: 1, amount: '1000.00' }, soon: { count: 1, amount: '1000.00' }, notAsked: 1 });
  });

  it('counts from the day the goods were accepted when that is entered, and back again', async () => {
    const path = `/small-suppliers/bills/purchase_bill/${late}/accepted`;
    expect(Object.keys((await c.put(path, { acceptedOn: addDays(today, 1) })).body.error.fieldIssues)).toEqual(['acceptedOn']);
    expect(await c.ok(c.put(path, { acceptedOn: ago(2) }))).toMatchObject({ acceptedOn: ago(2), daysLeft: 13, state: 'later' });
    expect(await c.ok(c.put(path, { acceptedOn: null }))).toMatchObject({ acceptedOn: null, daysLeft: -5, state: 'late' });
    expect((await c.put(`/small-suppliers/bills/expense/${late}/accepted`, { acceptedOn: null })).status).toBe(404);
  });

  it('drops a bill once it is paid', async () => {
    const cash = await c.ledgerId('Cash');
    const before = (await bills()).length;
    const paid = await c.post('/banking/payments', { date: today, counterparty: { kind: 'party', partyId: micro }, cashBankLedgerId: cash, amount: '1000.00', instrument: 'cash', allocations: [{ targetType: 'purchase_bill', targetId: late, amount: '1000.00' }] });
    expect([200, 201], JSON.stringify(paid.body)).toContain(paid.status);
    const doc = paid.body.document ?? paid.body;
    if (doc.status === 'draft') await c.ok(c.post(`/banking/payments/${doc.id}/post`, { expectedVersion: doc.version, confirmed: true }));
    expect(await bills()).toHaveLength(before - 1);
  });

  it('is closed to a role that does not see purchases, and one company never sees another', async () => {
    expect((await (await h.as('sales-user')).get('/small-suppliers/bills')).body.error.reason).toBe('RBAC_PERMISSION_MISSING');
    const other = await h.company([]);
    expect((await other.ok(other.get('/small-suppliers/suppliers?show=covered'))).total).toBe(0);
    expect((await other.put(`/small-suppliers/suppliers/${micro}`, { size: 'none', version: 0 })).status).toBe(404);
  });
});
