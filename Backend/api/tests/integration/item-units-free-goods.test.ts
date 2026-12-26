import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type Reply, type TestCompany } from './helpers/specialist.js';

/** T-6601, T-6602, T-6603, T-6606: item details, a second unit, free goods and a value method for one item. */
let h: Harness;
let c: TestCompany;
let customer: string;
let supplier: string;

interface Line {
  id: string;
  quantity: string;
  unitFactor: string;
  freeQuantity: string;
  returnedFree?: string;
  item: { unit: string };
}
interface Doc {
  id: string;
  version: number;
  lines: Line[];
  totals: { grandTotal: string; taxableTotal: string };
}
const line = (itemId: string, quantity: string, over: object = {}) => ({ itemId, quantity, rate: '100', ...over });
const made = async (reply: Promise<Reply>): Promise<Doc> => (await c.ok(reply)).document;
const invoice = (lines: object[], over: object = {}) => made(c.post('/sales/invoices', { date: '2026-06-10', customerId: customer, lines, ...over }));
const billBody = (lines: object[]) => ({ date: '2026-06-01', supplierId: supplier, supplierBillNumber: randomUUID().slice(0, 12), supplierBillDate: '2026-06-01', lines });
const bill = (lines: object[]) => made(c.post('/purchase/bills', billBody(lines)));
const post = (path: string, doc: Doc) => c.ok(c.post(`${path}/${doc.id}/post`, { expectedVersion: doc.version, confirmed: true }));
const issue = (path: string, doc: Doc) => made(c.post(`${path}/${doc.id}/issue`, { expectedVersion: doc.version }));
const refusal = async (reply: Promise<Reply>) => (await reply).body.error;
const stock = async (itemId: string) => (await c.ok(c.get(`/inventory/stock?itemIds=${itemId}`))).items[0];
const onHand = async (itemId: string) => Number((await stock(itemId)).quantity);

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['inventory', 'delivery_challans', 'sales_orders', 'purchase_orders', 'procurement', 'second_units', 'free_quantity']);
  customer = (await c.ok(c.post('/masters/parties', { name: 'Corner Shop', partyType: 'customer', stateCode: '27' }))).id;
  supplier = (await c.ok(c.post('/masters/parties', { name: 'Biscuit Maker', partyType: 'supplier', stateCode: '27' }))).id;
}, 60_000);
afterAll(() => h.close());

describe('item details', () => {
  let snacks: string;
  let sweet: string;

  it('keeps groups and categories apart, and counts their items', async () => {
    snacks = (await c.ok(c.post('/masters/item-groups', { kind: 'group', name: 'Snacks' }))).id;
    sweet = (await c.ok(c.post('/masters/item-groups', { kind: 'category', name: 'Sweet' }))).id;
    expect((await refusal(c.post('/masters/item-groups', { kind: 'group', name: 'snacks' }))).reason).toBe('MASTERS_ITEM_GROUP_NAME_TAKEN');
    await c.ok(c.post('/masters/item-groups', { kind: 'category', name: 'Snacks' }));
    const id = await c.item('Cream biscuit', { alias: 'CRB', barcode: '8901234567894', groupId: snacks, categoryId: sweet, maxStock: '40', openingStock: '50' });
    expect(await c.ok(c.get(`/masters/items/${id}`))).toMatchObject({ alias: 'CRB', groupName: 'Snacks', categoryName: 'Sweet' });
    expect((await c.ok(c.get('/masters/item-groups?kind=group'))).data).toMatchObject([{ name: 'Snacks', itemCount: 1 }]);
    expect((await refusal(c.post('/masters/items', { name: 'Odd', itemType: 'goods', hsnCode: '190531', unit: 'NOS', groupId: sweet }))).fields).toHaveProperty('groupId');
  });

  it('finds an item by its short name, its barcode and its group', async () => {
    const names = async (q: string) => (await c.ok(c.get(`/masters/items?${q}`))).data.map((i: { name: string }) => i.name);
    for (const q of ['search=crb', 'search=8901234567894', `groupId=${snacks}`, `categoryId=${sweet}`]) expect(await names(q)).toEqual(['Cream biscuit']);
  });

  it('never lets one barcode mean two things', async () => {
    const save = (over: object) => refusal(c.post('/masters/items', { name: randomUUID(), itemType: 'goods', hsnCode: '190531', unit: 'NOS', ...over }));
    expect((await save({ barcode: '8901234567894' })).fields).toHaveProperty('barcode');
    expect((await save({ altUnit: 'BOX', altUnitFactor: '10', altBarcode: '8901234567894' })).fields).toHaveProperty('altBarcode');
    expect((await save({ barcode: 'A1', altUnit: 'BOX', altUnitFactor: '10', altBarcode: 'A1' })).fields).toHaveProperty('altBarcode');
    expect((await save({ altUnit: 'BOX' })).fields).toHaveProperty('altUnitFactor');
    expect((await save({ altUnit: 'NOS', altUnitFactor: '10' })).fields).toHaveProperty('altUnit');
    expect((await save({ schemeBuyQuantity: '10' })).fields).toHaveProperty('schemeFreeQuantity');
  });

  it('shows what is above its maximum', async () => {
    const r = await c.ok(c.get('/inventory/stock?overOnly=true'));
    expect(r.items).toMatchObject([{ name: 'Cream biscuit', aboveMaximum: true, belowReorder: false }]);
    expect(r.totals.overStockCount).toBe(1);
    expect((await c.ok(c.get(`/inventory/stock?groupId=${snacks}`))).total).toBe(1);
  });
});

describe('a second unit', () => {
  let soap: string;
  beforeAll(async () => {
    soap = await c.item('Soap', { altUnit: 'BOX', altUnitFactor: '12' });
  });

  it('buys in boxes and keeps stock and cost in pieces', async () => {
    const doc = await bill([line(soap, '5', { unit: 'BOX', rate: '240' })]);
    expect(doc.lines[0]).toMatchObject({ item: { unit: 'BOX' }, unitFactor: '12' });
    expect(doc.totals.taxableTotal).toBe('1200.00');
    await post('/purchase/bills', doc);
    expect(await stock(soap)).toMatchObject({ quantity: '60.0000', unitCost: '20.0000', value: '1200.00' });
  });

  it('sells boxes and pieces on one invoice, and refuses a unit the item does not have', async () => {
    await post('/sales/invoices', await invoice([line(soap, '1', { unit: 'BOX', rate: '300' }), line(soap, '3', { rate: '30' })]));
    expect(await onHand(soap)).toBe(45);
    expect(await refusal(c.post('/sales/invoices', { date: '2026-06-10', customerId: customer, lines: [line(soap, '1', { unit: 'KGS' })] }))).toMatchObject({ reason: 'SALES_UNIT_INVALID', params: { lineNo: 1, unit: 'KGS' } });
  });

  it('carries the unit from order to challan to invoice, though the item changed since', async () => {
    const order = await issue('/sales/orders', await made(c.post('/sales/orders', { date: '2026-06-10', customerId: customer, lines: [line(soap, '2', { unit: 'BOX' })] })));
    await c.ok(c.patch(`/masters/items/${soap}`, { altUnitFactor: '10' }));
    const challan = await made(c.post('/sales/conversions', { targetType: 'delivery_challan', sources: [{ documentId: order.id }] }));
    expect(challan.lines[0]).toMatchObject({ item: { unit: 'BOX' }, unitFactor: '12' });
    await issue('/sales/challans', challan);
    expect(await onHand(soap)).toBe(21);
    await c.ok(c.patch(`/masters/items/${soap}`, { altUnitFactor: '12' }));
  });

  it('counts an item-wise report in the item\'s own unit', async () => {
    const { data } = await c.ok(c.get('/reports/item-wise-sales?dateFrom=2026-06-01&dateTo=2026-06-30'));
    const row = data.find((r: object) => JSON.stringify(r).includes('Soap'));
    expect(row).toMatchObject({ unit: 'NOS' });
    expect(Number(row.salesQty)).toBe(15);
  });
});

describe('free goods', () => {
  let tea: string;
  beforeAll(async () => {
    tea = await c.item('Tea', { schemeBuyQuantity: '10', schemeFreeQuantity: '1' });
  });

  it('spreads the cost over what was paid for and what came free', async () => {
    const doc = await bill([line(tea, '100', { freeQuantity: '10', rate: '110' })]);
    expect(doc.totals.taxableTotal).toBe('11000.00');
    await post('/purchase/bills', doc);
    expect(await stock(tea)).toMatchObject({ quantity: '110.0000', unitCost: '100.0000' });
  });

  it('charges for ten and sends eleven', async () => {
    const doc = await invoice([line(tea, '10', { freeQuantity: '1' })]);
    expect(doc.totals.taxableTotal).toBe('1000.00');
    await post('/sales/invoices', doc);
    expect(await onHand(tea)).toBe(99);

    // Coming back: the free one may come too, but never more than went out.
    const note = (quantity: string, freeQuantity: string) => ({ kind: 'return', reason: 'Not needed', date: '2026-06-11', lines: [{ sourceLineId: doc.lines[0]!.id, quantity, freeQuantity }] });
    const draft = await made(c.post(`/sales/invoices/${doc.id}/credit-note`, { kind: 'return', reason: 'Not needed' }));
    expect(draft.lines[0]).toMatchObject({ freeQuantity: '1.0000' });
    const tooMuch = await made(c.put(`/sales/credit-notes/${draft.id}`, { ...note('10', '2'), expectedVersion: draft.version }));
    expect(await refusal(c.post(`/sales/credit-notes/${draft.id}/post`, { expectedVersion: tooMuch.version, confirmed: true }))).toMatchObject({ reason: 'SALES_CREDIT_NOTE_EXCEEDS_INVOICE', params: { lineNo: 1, remaining: '1' } });
    const saved = await made(c.put(`/sales/credit-notes/${draft.id}`, { ...note('10', '1'), expectedVersion: tooMuch.version }));
    await post('/sales/credit-notes', saved);
    expect(await onHand(tea)).toBe(110);
    expect((await c.ok(c.get(`/sales/invoices/${doc.id}`))).lines[0].returnedFree).toBe('1.0000');
  });

  it('receives goods and free goods from an order in boxes', async () => {
    const jam = await c.item('Jam', { altUnit: 'BOX', altUnitFactor: '6' });
    const order = await issue('/purchase/orders', await made(c.post('/purchase/orders', { date: '2026-06-01', supplierId: supplier, lines: [line(jam, '10', { unit: 'BOX', freeQuantity: '2', rate: '72' })] })));
    const receipt = (over: object) => c.post('/procurement/receipts', { orderId: order.id, date: '2026-06-02', lines: [{ orderLineId: order.lines[0]!.id, rejected: '0', ...over }] });
    await c.ok(receipt({ received: '5' }));
    expect(await stock(jam)).toMatchObject({ quantity: '36.0000', value: '360.00' });
    expect((await refusal(receipt({ received: '5', free: '2' }))).fields).toHaveProperty('lines.0.free');
    await c.ok(receipt({ received: '5' }));
    expect(await onHand(jam)).toBe(72);
  });
});

describe('a value method for one item', () => {
  it('values one item first in, first out while the company uses the average', async () => {
    const ids = [await c.item('Fifo oil'), await c.item('Average oil')] as const;
    const years = (await c.ok(c.get(`/inventory/items/${ids[0]}/valuation-methods`))).years;
    const year = years.find((y: { label: string }) => y.label.includes('2026'));
    expect(year).toMatchObject({ own: null, method: 'weighted_average', changeable: true });
    const set = (method: string | null) => c.put(`/inventory/items/${ids[0]}/valuation-methods/${year.financialYearId}`, { method });
    expect((await c.ok(set('fifo'))).years.find((y: { financialYearId: string }) => y.financialYearId === year.financialYearId)).toMatchObject({ own: 'fifo', method: 'fifo' });

    for (const rate of ['10', '20']) await post('/purchase/bills', await bill(ids.map((id) => line(id, '10', { rate }))));
    await post('/sales/invoices', await invoice(ids.map((id) => line(id, '10'))));
    expect(Number((await stock(ids[0])).value)).toBe(200);
    expect(Number((await stock(ids[1])).value)).toBe(150);
    const report = await c.ok(c.get('/inventory/reports/valuation?search=oil'));
    expect(report.rows.map((r: { ownMethod?: string }) => r.ownMethod)).toEqual([undefined, 'fifo']);
    // Once goods have moved the year is fixed, or its profit would change.
    expect(await refusal(set(null))).toMatchObject({ reason: 'INVENTORY_METHOD_LOCKED' });
  });
});
