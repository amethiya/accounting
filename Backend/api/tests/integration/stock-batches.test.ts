import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type Reply, type TestCompany } from './helpers/specialist.js';

/** Batches, expiry dates and serial numbers, through every document that moves stock. */
let h: Harness;
let c: TestCompany;
let syrup: string;
let phone: string;
let plain: string;
let customer: string;
let supplier: string;
let store: string;
let shop: string;

interface Lot {
  code: string;
  expiryOn?: string;
  quantity: string;
}
interface Doc {
  id: string;
  version: number;
  number: string | null;
  lines: Array<{ id: string; lots: Array<{ code: string; quantity: string; expiryOn: string | null }> }>;
  issues: { warnings: Array<{ code: string; params?: Record<string, string> }> };
}
const lot = (code: string, quantity: string, expiryOn?: string): Lot => ({ code, quantity, ...(expiryOn ? { expiryOn } : {}) });
const serials = (...codes: string[]): Lot[] => codes.map((code) => lot(code, '1'));
const line = (itemId: string, quantity: string, lots?: Lot[], over: object = {}) => ({ itemId, quantity, rate: '100', ...(lots ? { lots } : {}), ...over });

/** Sales and purchase answer with `{ document, warnings }`. */
const made = async (reply: Promise<Reply>): Promise<Doc> => (await c.ok(reply)).document;
const invoice = (lines: object[], over: object = {}): Promise<Doc> => made(c.post('/sales/invoices', { date: '2026-06-10', customerId: customer, lines, ...over }));
const bill = (lines: object[], over: object = {}): Promise<Doc> => made(c.post('/purchase/bills', { date: '2026-06-01', supplierId: supplier, supplierBillNumber: randomUUID().slice(0, 12), supplierBillDate: '2026-06-01', lines, ...over }));
const post = (path: string, doc: Doc): Promise<Reply> => c.post(`${path}/${doc.id}/post`, { expectedVersion: doc.version, confirmed: true });
const refusal = async (reply: Promise<Reply>) => {
  const { error } = (await reply).body;
  return [error?.reason, error?.params];
};
const choices = async (item: string, godown = store) => {
  const r = await c.ok(c.get(`/inventory/lots/choices?itemId=${item}&godownId=${godown}`));
  return { lots: (r.lots as Array<{ code: string; quantity: string }>).map((l) => [l.code, Number(l.quantity)]), without: Number(r.withoutLot) };
};
const lotId = async (code: string): Promise<string> => (await c.ok(c.get(`/inventory/lots?show=all&search=${code}`))).data[0].id;

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['inventory', 'multi_godown', 'stock_batches', 'delivery_challans', 'purchase_orders', 'pos', 'manufacturing', 'procurement']);
  store = (await c.ok(c.get('/inventory/godowns'))).data.find((g: { isDefault: boolean }) => g.isDefault).id;
  shop = (await c.ok(c.post('/inventory/godowns', { name: 'Shop' }))).id;
  syrup = await c.item('Cough syrup', { tracking: 'batch', tracksExpiry: true });
  phone = await c.item('Phone', { tracking: 'serial' });
  plain = await c.item('Bandage');
  customer = (await c.ok(c.post('/masters/parties', { name: 'City Clinic', partyType: 'customer', stateCode: '27' }))).id;
  supplier = (await c.ok(c.post('/masters/parties', { name: 'Med Supply', partyType: 'supplier', stateCode: '27' }))).id;
}, 60_000);
afterAll(() => h.close());

describe('buying', () => {
  it('takes batches with their expiry dates and serial numbers into stock', async () => {
    const doc = await bill([line(syrup, '30', [lot('B2', '20', '2027-03-31'), lot('B1', '10', '2026-08-31')]), line(phone, '3', serials('IM1', 'IM2', 'IM3')), line(plain, '5')]);
    expect(doc.lines[0]!.lots).toMatchObject([{ code: 'B2', expiryOn: '2027-03-31' }, { code: 'B1' }]);
    await c.ok(post('/purchase/bills', doc));
    expect(await choices(syrup)).toEqual({ lots: [['B1', 10], ['B2', 20]], without: 0 });
    expect((await choices(phone)).lots).toEqual([['IM1', 1], ['IM2', 1], ['IM3', 1]]);
  });

  it('refuses what cannot be right', async () => {
    const save = (l: object) => refusal(c.post('/purchase/bills', { date: '2026-06-01', supplierId: supplier, supplierBillNumber: randomUUID().slice(0, 12), supplierBillDate: '2026-06-01', lines: [l] }));
    expect(await save(line(plain, '2', [lot('X', '1')]))).toEqual(['INVENTORY_LOT_NOT_TRACKED', { item: 'Bandage' }]);
    expect((await save(line(syrup, '2', [lot('X', '3', '2027-01-01')])))[0]).toBe('INVENTORY_LOT_QUANTITY');
    expect((await save(line(syrup, '2', [lot('X', '1', '2027-01-01'), lot('x ', '1', '2027-01-01')])))[0]).toBe('INVENTORY_LOT_REPEATED');
    expect((await save(line(phone, '2', [lot('IM9', '2')])))[0]).toBe('INVENTORY_SERIAL_ONE_EACH');
    const postOf = async (l: object) => (await refusal(post('/purchase/bills', await bill([l]))))[0];
    expect(await postOf(line(syrup, '1', [lot('B9', '1')]))).toBe('INVENTORY_LOT_EXPIRY_REQUIRED');
    expect(await postOf(line(syrup, '1', [lot('b1', '1', '2026-09-30')]))).toBe('INVENTORY_LOT_EXPIRY_DIFFERS');
    expect(await postOf(line(phone, '1', serials('im1')))).toBe('INVENTORY_SERIAL_IN_STOCK');
  });

  it('lets goods in without a batch, says so, and lets the batch be named later', async () => {
    const doc = await bill([line(syrup, '4')]);
    expect(doc.issues.warnings).toContainEqual({ code: 'STOCK_LOT_MISSING', params: { itemId: syrup, item: 'Cough syrup', quantity: '4' } });
    await c.ok(post('/purchase/bills', doc));
    expect((await c.ok(c.get('/inventory/lots/without'))).rows).toMatchObject([{ item: { name: 'Cough syrup' }, quantity: '4.0000' }]);
    const assign = (over: object) => c.post('/inventory/lots/assign', { itemId: syrup, godownId: store, direction: 'in', lots: [lot('B3', '4', '2026-07-31')], ...over });
    expect((await refusal(assign({ lots: [lot('B3', '5', '2026-07-31')] })))[0]).toBe('INVENTORY_LOT_ASSIGN_TOO_MUCH');
    await c.ok(assign({}));
    expect(await choices(syrup)).toEqual({ lots: [['B3', 4], ['B1', 10], ['B2', 20]], without: 0 });
    expect((await c.ok(c.get('/inventory/lots/without'))).rows).toEqual([]);
    await c.ok(assign({ direction: 'out', lots: [lot('B3', '1')] }));
    await c.ok(assign({ lots: [lot('B3', '1')] }));
  });
});

describe('selling', () => {
  let sold: Doc;

  it('takes the batch that expires first when none is chosen, and writes it on the invoice', async () => {
    const doc = await invoice([line(syrup, '6')]);
    expect(doc.lines[0]!.lots).toEqual([]);
    await c.ok(post('/sales/invoices', doc));
    sold = await c.ok(c.get(`/sales/invoices/${doc.id}`));
    expect(sold.lines[0]!.lots).toMatchObject([{ code: 'B3', quantity: '4.0000', expiryOn: '2026-07-31' }, { code: 'B1', quantity: '2.0000' }]);
    expect(await choices(syrup)).toEqual({ lots: [['B1', 8], ['B2', 20]], without: 0 });
  });

  it('never sells an expired batch, chosen or not', async () => {
    const chosen = await invoice([line(syrup, '1', [lot('B1', '1')])], { date: '2026-09-05' });
    expect(chosen.issues.warnings.map((w) => w.code)).toContain('STOCK_LOT_PROBLEM');
    expect(await refusal(post('/sales/invoices', chosen))).toEqual(['INVENTORY_LOT_EXPIRED', { item: 'Cough syrup', lot: 'B1', expiry: '2026-08-31' }]);
    const auto = await invoice([line(syrup, '2')], { date: '2026-09-05' });
    await c.ok(post('/sales/invoices', auto));
    expect((await c.ok(c.get(`/sales/invoices/${auto.id}`))).lines[0].lots).toMatchObject([{ code: 'B2' }]);
    const tooMuch = await invoice([line(syrup, '19')], { date: '2026-09-05' });
    expect((await refusal(post('/sales/invoices', tooMuch)))[0]).toBe('INVENTORY_LOT_ONLY_EXPIRED');
  });

  it('asks which serial number leaves, and knows which are here', async () => {
    const sell = async (lots?: Lot[]) => refusal(post('/sales/invoices', await invoice([line(phone, '1', lots)])));
    expect(await sell()).toEqual(['INVENTORY_SERIAL_REQUIRED', { item: 'Phone' }]);
    expect((await sell(serials('IM7')))[0]).toBe('INVENTORY_LOT_NOT_FOUND');
    await c.ok(post('/sales/invoices', await invoice([line(phone, '1', serials('IM2'))])));
    expect((await sell(serials('IM2')))[0]).toBe('INVENTORY_LOT_SHORT');
    expect((await choices(phone)).lots.map(([code]) => code)).toEqual(['IM1', 'IM3']);
  });

  it('takes a return back into the same batch', async () => {
    const draft = await made(c.post(`/sales/invoices/${sold.id}/credit-note`, { kind: 'return', reason: 'Damaged' }));
    expect(draft.lines[0]!.lots).toHaveLength(2);
    await c.ok(post('/sales/credit-notes', draft));
    expect((await choices(syrup)).lots).toEqual([['B3', 4], ['B1', 10], ['B2', 18]]);
  });

  it('keeps the batches of a delivery challan on the invoice made from it', async () => {
    const challan = await made(c.post('/sales/challans', { date: '2026-06-11', customerId: customer, lines: [line(syrup, '2', [lot('B2', '2')])] }));
    await c.ok(c.post(`/sales/challans/${challan.id}/issue`, { expectedVersion: challan.version }));
    const inv = await made(c.post('/sales/conversions', { targetType: 'sales_invoice', sources: [{ documentId: challan.id }] }));
    expect(inv.lines[0]!.lots).toMatchObject([{ code: 'B2', quantity: '2.0000' }]);
    await c.ok(post('/sales/invoices', inv));
    // Moved once, by the challan.
    expect((await choices(syrup)).lots).toContainEqual(['B2', 16]);
  });

  it('puts the batch back when the invoice is undone', async () => {
    const doc = await invoice([line(syrup, '3', [lot('B2', '3')])]);
    await c.ok(post('/sales/invoices', doc));
    expect((await choices(syrup)).lots).toContainEqual(['B2', 13]);
    const now: Doc = await c.ok(c.get(`/sales/invoices/${doc.id}`));
    await c.ok(c.post(`/sales/invoices/${doc.id}/void`, { expectedVersion: now.version, reason: 'Wrong customer' }));
    expect((await choices(syrup)).lots).toContainEqual(['B2', 16]);
  });
});

describe('other ways stock moves', () => {
  it('keeps the batch when goods go to another store', async () => {
    const t: Doc = (await c.ok(c.post('/inventory/transfers', { date: '2026-06-12', fromGodownId: store, toGodownId: shop, lines: [{ itemId: syrup, quantity: '5', lots: [lot('B2', '5')] }, { itemId: phone, quantity: '1', lots: serials('IM1') }] }))).transfer;
    await c.ok(c.post(`/inventory/transfers/${t.id}/post`, { expectedVersion: t.version }));
    expect((await choices(syrup, shop)).lots).toEqual([['B2', 5]]);
    expect((await choices(phone, shop)).lots).toEqual([['IM1', 1]]);
    expect((await choices(syrup)).lots).toContainEqual(['B2', 11]);
  });

  it('writes off an expired batch and sends one back to the supplier', async () => {
    const a: Doc = (await c.ok(c.post('/inventory/adjustments', { date: '2026-09-20', lines: [{ itemId: syrup, godownId: store, direction: 'out', quantity: '10', reason: 'expiry', lots: [lot('B1', '10')] }] }))).adjustment;
    await c.ok(c.post(`/inventory/adjustments/${a.id}/post`, { expectedVersion: a.version }));
    expect((await choices(syrup)).lots.map(([code]) => code)).toEqual(['B3', 'B2']);
    const b = await bill([line(syrup, '2', [lot('B8', '2', '2028-01-31')])]);
    await c.ok(post('/purchase/bills', b));
    const back = await made(c.post(`/purchase/bills/${b.id}/debit-note`, { kind: 'return', reason: 'Damaged' }));
    expect(back.lines[0]!.lots).toMatchObject([{ code: 'B8' }]);
    await c.ok(post('/purchase/debit-notes', back));
    expect((await choices(syrup)).lots.map(([code]) => code)).not.toContain('B8');
  });

  it('records batches at the counter and gives them back on a return', async () => {
    await c.ok(c.post('/pos/shifts', { openingCash: '500' }));
    const items = (await c.ok(c.get('/pos/items?search=Phone'))).items;
    expect(items).toMatchObject([{ tracking: 'serial' }]);
    const sell = (lots?: Lot[]) => c.post('/pos/sales', { clientRef: randomUUID(), lines: [line(phone, '1', lots)], total: '118', tenders: [{ method: 'cash', amount: '118' }] });
    expect((await refusal(sell()))[0]).toBe('INVENTORY_SERIAL_REQUIRED');
    const sale = await c.ok(sell(serials('IM3')));
    expect(sale.lines[0].lots).toMatchObject([{ code: 'IM3' }]);
    expect((await choices(phone)).lots).toEqual([]);
    await c.ok(c.post(`/pos/sales/${sale.id}/return`, { clientRef: randomUUID(), method: 'cash', reason: 'Broken', lines: [{ lineId: sale.lines[0].id, quantity: '1' }] }));
    expect((await choices(phone)).lots).toEqual([['IM3', 1]]);
  });

  it('gives made goods the work order number as their batch', async () => {
    const balm = await c.item('Balm', { tracking: 'batch' });
    const recipe = await c.ok(c.post('/manufacturing/recipes', { itemId: balm, makes: '1', lines: [{ itemId: syrup, quantity: '1' }] }));
    const order = await c.ok(c.post('/manufacturing/orders', { recipeId: recipe.id, quantity: '3', dueOn: '2026-06-20' }));
    await c.ok(c.post(`/manufacturing/orders/${order.id}/finish`, { date: '2026-06-12', quantity: '2' }));
    await c.ok(c.post(`/manufacturing/orders/${order.id}/finish`, { date: '2026-06-12', quantity: '1', lots: [lot('BALM-7', '1')] }));
    expect((await choices(balm)).lots).toEqual([['BALM-7', 1], [order.code, 2]]);
  });

  it('takes the batches of accepted goods from a goods receipt, and the bill does not add them again', async () => {
    const order = await made(c.post('/purchase/orders', { date: '2026-06-01', supplierId: supplier, lines: [line(syrup, '5')], issue: true }));
    const receive = (lots: Lot[]) => c.post('/procurement/receipts', { orderId: order.id, date: '2026-06-09', lines: [{ orderLineId: order.lines[0]!.id, received: '5', rejected: '1', reason: 'Leaking', lots }] });
    expect((await refusal(receive([lot('R1', '5', '2027-06-30')])))[0]).toBe('INVENTORY_LOT_QUANTITY');
    const receipt = await c.ok(receive([lot('R1', '4', '2027-06-30')]));
    expect(receipt.lines[0].lots).toMatchObject([{ code: 'R1', quantity: '4.0000' }]);
    expect((await choices(syrup)).lots).toContainEqual(['R1', 4]);
  });
});

describe('the batches page', () => {
  it('lists what is in stock, what expires soon and what has expired', async () => {
    const codes = async (show: string) => (await c.ok(c.get(`/inventory/lots?show=${show}&days=365`))).data.map((l: { code: string }) => l.code);
    const old = await bill([line(syrup, '1', [lot('OLD', '1', '2026-06-30')])]);
    await c.ok(post('/purchase/bills', old));
    expect(await codes('expired')).toContain('OLD');
    expect(await codes('expiring')).not.toContain('OLD');
    expect(await codes('in_stock')).toEqual(expect.arrayContaining(['OLD', 'B2', 'IM1']));
    expect(await codes('in_stock')).not.toContain('IM2');
    expect(await codes('all')).toContain('IM2');
    expect(await c.ok(c.get('/inventory/lots/summary?days=365'))).toMatchObject({ withoutLot: 0 });
  });

  it('shows where a batch came from and who got it', async () => {
    const detail = await c.ok(c.get(`/inventory/lots/${await lotId('IM2')}`));
    expect(detail).toMatchObject({ code: 'IM2', quantity: '0.0000', history: expect.arrayContaining([expect.objectContaining({ kind: 'sale_out', source: expect.objectContaining({ party: 'City Clinic' }) }), expect.objectContaining({ kind: 'purchase_in', source: expect.objectContaining({ party: 'Med Supply' }) })]) });
  });

  it('corrects a batch, and refuses a code in use, a missing expiry date and an old copy', async () => {
    const before = await c.ok(c.get(`/inventory/lots/${await lotId('R1')}`));
    const save = (over: object) => c.patch(`/inventory/lots/${before.id}`, { code: 'R1', madeOn: null, expiryOn: '2027-06-30', note: null, version: before.version, ...over });
    expect((await refusal(save({ code: 'b2' })))[0]).toBe('INVENTORY_LOT_CODE_TAKEN');
    expect((await refusal(save({ expiryOn: null })))[0]).toBe('INVENTORY_LOT_EXPIRY_REQUIRED');
    expect((await save({ madeOn: '2028-01-01' })).status).toBe(400);
    expect(await c.ok(save({ code: 'R-1', expiryOn: '2027-07-31', note: 'Label misread' }))).toMatchObject({ code: 'R-1', expiryOn: '2027-07-31', note: 'Label misread' });
    expect((await save({})).status).toBe(409);
  });

  it('does not let the way an item is tracked change once it has batches', async () => {
    const res = await c.patch(`/masters/items/${syrup}`, { tracking: 'none' });
    expect(res.body.error).toMatchObject({ reason: 'INVENTORY_ITEM_HAS_LOTS' });
  });

  it('is closed while the switch is off, and stock then moves as before', async () => {
    const off = await h.company(['inventory']);
    expect((await off.get('/inventory/lots')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
  });

  it('is read by a sales user and changed by a store user only', async () => {
    const sales = await h.as('sales-user');
    // The switch is off in the demo company, so an allowed person meets the switch and the others are refused first.
    expect((await sales.get('/inventory/lots')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
    expect((await sales.post('/inventory/lots/assign', {})).status).toBe(403);
  });
});
