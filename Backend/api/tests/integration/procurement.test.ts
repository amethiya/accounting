import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

let h: Harness;
let c: TestCompany;
let supplier: string;
let desk: string;
let order: { id: string; version: number; lines: Array<{ id: string }> };

const settings = (over: object = {}) => c.ok(c.put('/procurement/settings', { allowSelfApproval: true, ...over }));
const stock = async (item = desk) => Number((await c.sql<{ q: string }>(`SELECT COALESCE(sum(CASE direction WHEN 'in' THEN quantity ELSE -quantity END), 0) AS q FROM stock_movements WHERE company_id = $1 AND item_id = $2 AND voided_at IS NULL`, [c.id, item]))[0]!.q);
const makeOrder = async (quantity = '10', over: object = {}) => {
  const draft = await c.ok(c.post('/purchase/orders', { date: '2026-06-01', supplierId: supplier, expectedDate: '2026-06-10', lines: [{ itemId: desk, quantity, rate: '100' }], issue: true, ...over }));
  return c.ok(c.get(`/purchase/orders/${draft.document.id}`));
};
const receive = (o: { id: string; lines: Array<{ id: string }> }, received: string, over: object = {}, line: object = {}) =>
  c.post('/procurement/receipts', { orderId: o.id, date: '2026-06-09', lines: [{ orderLineId: o.lines[0]!.id, received, ...line }], ...over });
const saveBill = async (draft: { id: string; version: number; date: string }, number: string, line: object) =>
  (
    await c.ok(
      c.put(`/purchase/bills/${draft.id}`, {
        expectedVersion: draft.version, date: draft.date, supplierId: supplier, supplierBillNumber: number, supplierBillDate: draft.date, lines: [{ itemId: desk, ...line }],
      }),
    )
  ).document;
const billOf = async (o: { id: string }, number: string, change: object = {}) => {
  const { id } = await c.ok(c.post(`/procurement/orders/${o.id}/bill`));
  const draft = await c.ok(c.get(`/purchase/bills/${id}`));
  const l = draft.lines[0];
  return saveBill(draft, number, { quantity: l.quantity, rate: l.rate, sourceLineId: l.source.lineId, ...change });
};
const postBill = (bill: { id: string; version: number }) => c.post(`/purchase/bills/${bill.id}/post`, { expectedVersion: bill.version, confirmed: true });

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['procurement', 'purchase_orders', 'inventory']);
  supplier = (await c.ok(c.post('/masters/parties', { name: 'Wood Works', partyType: 'supplier', stateCode: '27' }))).id;
  desk = await c.item('Desk');
}, 60_000);
afterAll(() => h.close());

describe('requests to buy', () => {
  let request: { id: string; version: number; lines: Array<{ id: string }> };
  const body = (over: object = {}) => ({ title: 'Desks for the new floor', neededBy: '2099-01-01', lines: [{ itemId: desk, quantity: '4', rate: '100' }, { itemId: desk, quantity: '1', rate: '90', note: 'Small one' }], ...over });

  it('is closed while the feature is off', async () => {
    expect((await (await h.company([])).get('/procurement/requisitions')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
  });

  it('is drafted, changed, sent, and approved by somebody else', async () => {
    request = await c.ok(c.post('/procurement/requisitions', body()));
    expect(request).toMatchObject({ code: 'REQ-00001', status: 'draft', estimate: '490.00' });
    expect((await c.post('/procurement/requisitions', body({ lines: [] }))).status).toBe(400);
    request = await c.ok(c.put(`/procurement/requisitions/${request.id}`, { ...body({ title: 'Desks' }), version: request.version }));
    expect(request.lines).toHaveLength(2);
    request = await c.ok(c.post(`/procurement/requisitions/${request.id}/submit`, { version: request.version }));
    const decide = (over: object) => c.post(`/procurement/requisitions/${request.id}/decision`, { version: request.version, ...over });
    expect((await decide({ approve: true })).body.error.reason).toBe('REQUISITION_OWN_APPROVAL');
    await settings();
    expect(Object.keys((await decide({ approve: false })).body.error.fieldIssues)).toEqual(['reason']);
    expect((await decide({ approve: true, version: 1 })).body.error.reason).toBe('MODULE_VERSION_CONFLICT');
    request = await c.ok(decide({ approve: true }));
    expect(request).toMatchObject({ status: 'approved', decision: { reason: null } });
  });

  it('becomes purchase orders, each line once, and opens again when an order is discarded', async () => {
    const path = `/procurement/requisitions/${request.id}/order`;
    const first = await c.ok(c.post(path, { supplierId: supplier, lineIds: [request.lines[0]!.id] }));
    expect(await c.ok(c.get(`/purchase/orders/${first.id}`))).toMatchObject({ status: 'draft', expectedDate: '2099-01-01' });
    expect((await c.post(path, { supplierId: supplier, lineIds: [request.lines[0]!.id] })).body.error.reason).toBe('REQUISITION_ALREADY_ORDERED');
    await c.ok(c.post(path, { supplierId: supplier }));
    expect((await c.ok(c.get('/procurement/requisitions?status=ordered'))).total).toBe(1);
    expect((await c.post(path, { supplierId: supplier })).body.error.reason).toBe('REQUISITION_ALREADY_ORDERED');
    expect((await c.post(`/procurement/requisitions/${request.id}/cancel`, { version: request.version, reason: 'x' })).body.error.reason).toBe('REQUISITION_ALREADY_ORDERED');
    await c.sql(`UPDATE purchase_documents SET status = 'discarded' WHERE id = $1`, [first.id]);
    expect((await c.ok(c.get(`/procurement/requisitions/${request.id}`))).status).toBe('approved');
  });

  it('skips approval below the limit, but not when a price is missing', async () => {
    await settings({ autoApproveBelow: '1000' });
    const send = async (lines: object[]) => {
      const r = await c.ok(c.post('/procurement/requisitions', body({ lines })));
      return (await c.ok(c.post(`/procurement/requisitions/${r.id}/submit`, { version: r.version }))).status;
    };
    expect(await send([{ itemId: desk, quantity: '9', rate: '100' }])).toBe('approved');
    expect(await send([{ itemId: desk, quantity: '10', rate: '100' }])).toBe('submitted');
    expect(await send([{ itemId: desk, quantity: '1' }])).toBe('submitted');
    await settings();
  });

  it('hides estimates from a person who may not see costs', async () => {
    const store = await h.as('store-user');
    const reply = await store.get('/procurement/requisitions');
    expect([200, 409]).toContain(reply.status);
    if (reply.status === 200) expect(reply.body.data.every((r: { estimate: string | null }) => r.estimate === null)).toBe(true);
  });
});

describe('receiving goods', () => {
  it('puts accepted goods into stock at the order price and keeps rejected ones out', async () => {
    order = await makeOrder();
    const receipt = await c.ok(receive(order, '6', { deliveryNote: 'DC-7' }, { rejected: '1', reason: 'Scratched' }));
    expect(receipt).toMatchObject({ code: 'GR-00001', order: { id: order.id }, rejected: true, status: 'posted' });
    expect(await stock()).toBe(5);
    const [m] = await c.sql<{ unit_cost: string; kind: string }>(`SELECT unit_cost, kind FROM stock_movements WHERE company_id = $1 AND source_type = 'goods_receipt'`, [c.id]);
    expect(m).toMatchObject({ kind: 'purchase_in', unit_cost: '100.0000' });
    expect(await c.ok(c.get(`/procurement/orders/${order.id}`))).toMatchObject({ receivedPercent: '50', toBill: true, lines: [{ ordered: '10', accepted: '5', billed: '0', remaining: '5' }] });
    expect((await c.ok(c.get('/procurement/orders?show=late'))).data.map((o: { id: string }) => o.id)).toContain(order.id);
  });

  it('refuses more than was ordered, a wrong date, and rejecting more than came', async () => {
    const issues = async (r: ReturnType<typeof receive>) => Object.keys((await r).body.error.fieldIssues);
    expect(await issues(receive(order, '6'))).toEqual(['lines.0.received']);
    expect(await issues(receive(order, '1', { date: '2026-05-01' }))).toEqual(['date']);
    expect(await issues(receive(order, '1', {}, { rejected: '2' }))).toEqual(['lines.0.rejected']);
    expect(await issues(receive(order, '0'))).toEqual(['lines']);
    await settings({ quantityTolerance: '10' });
    const extra = await c.ok(receive(order, '6'));
    expect(await stock()).toBe(11);
    const undone = await c.ok(c.post(`/procurement/receipts/${extra.id}/void`, { version: extra.version, reason: 'Counted wrong' }));
    expect(undone).toMatchObject({ status: 'voided', voidReason: 'Counted wrong' });
    expect(await stock()).toBe(5);
    await settings();
  });

  it('bills what was accepted without moving stock again', async () => {
    const bill = await billOf(order, 'WW-1');
    expect(Number(bill.lines[0].quantity)).toBe(5);
    await c.ok(postBill(bill));
    expect(await stock()).toBe(5);
    expect(await c.balance('Purchase')).toBe('500.00');
    expect(await c.outOfBalance()).toBe('0.00');
    expect((await c.post(`/procurement/orders/${order.id}/bill`)).body.error.reason).toBe('NOTHING_TO_BILL');
    const o = await c.ok(c.get(`/purchase/orders/${order.id}`));
    expect((await c.post(`/purchase/orders/${order.id}/close`, { expectedVersion: o.version })).status).toBe(200);
    expect((await receive(order, '1')).body.error.reason).toBe('RECEIPT_ORDER_NOT_OPEN');
  });

  it('will not void an order that has goods', async () => {
    const o = await makeOrder();
    await c.ok(receive(o, '1'));
    expect((await c.post(`/purchase/orders/${o.id}/void`, { expectedVersion: o.version, reason: 'x' })).body.error.reason).toBe('RECEIPT_ORDER_HAS_GOODS');
  });

  it('leaves orders billed the old way alone', async () => {
    const plain = await h.company(['purchase_orders', 'inventory']);
    const main = c;
    const [mainSupplier, mainDesk] = [supplier, desk];
    c = plain;
    supplier = (await c.ok(c.post('/masters/parties', { name: 'Wood Works', partyType: 'supplier', stateCode: '27' }))).id;
    desk = await c.item('Desk');
    const o = await makeOrder();
    const { document } = await c.ok(c.post('/purchase/conversions', { sources: [{ documentId: o.id }] }));
    const bill = await saveBill(document, 'OLD-1', { quantity: '10', rate: '100', sourceLineId: o.lines[0]!.id });
    await c.ok(postBill(bill));
    expect(await stock()).toBe(10);
    const s = await c.ok(c.get('/settings'));
    await c.ok(c.put('/settings/features', { expectedVersion: s.version, features: [{ key: 'procurement', enabled: true }] }));
    expect((await receive(o, '1')).body.error.reason).toBe('RECEIPT_ORDER_BILLED');
    [c, supplier, desk] = [main, mainSupplier, mainDesk];
  });
});

describe('checking bills', () => {
  it('flags a price or quantity that differs and holds the bill until it is accepted', async () => {
    await settings({ holdBills: true });
    const o = await makeOrder('10');
    await c.ok(receive(o, '4'));
    const bill = await billOf(o, 'WW-2', { rate: '110', quantity: '5' });
    const [match] = (await c.ok(c.get('/procurement/bills?search=WW-2'))).data;
    expect(match).toMatchObject({ status: 'difference', posted: false, lines: [{ ordered: '10', accepted: '4', billed: '5', orderRate: '100.00', billRate: '110.00', issues: ['not_received', 'rate'] }] });
    expect((await postBill(bill)).body.error.reason).toBe('BILL_MATCH_DIFFERENCE');
    expect(await c.ok(c.post(`/procurement/bills/${bill.id}/accept`, { reason: 'Price went up' }))).toMatchObject({ status: 'accepted', acceptedReason: 'Price went up' });
    const changed = await saveBill(bill, 'WW-2', { quantity: '5', rate: '120', sourceLineId: o.lines[0]!.id });
    expect((await postBill(changed)).body.error.reason).toBe('BILL_MATCH_DIFFERENCE');
    await c.ok(c.post(`/procurement/bills/${bill.id}/accept`, { reason: 'Agreed again' }));
    await c.ok(postBill(changed));
  });

  it('lets small differences through the tolerance', async () => {
    await settings({ holdBills: true, rateTolerance: '5' });
    const o = await makeOrder('3');
    await c.ok(receive(o, '3'));
    const bill = await billOf(o, 'WW-3', { rate: '104' });
    await c.ok(postBill(bill));
    expect((await c.ok(c.get('/procurement/bills?show=all&search=WW-3'))).data[0]).toMatchObject({ status: 'matched', posted: true });
    expect((await c.post(`/procurement/bills/${bill.id}/accept`, { reason: 'x' })).body.error.reason).toBe('MODULE_STATE_INVALID');
  });

  it('scores suppliers on time and rejects', async () => {
    const [row] = (await c.ok(c.get('/procurement/suppliers?from=2026-06-01&to=2026-06-30'))).data;
    expect(row).toMatchObject({ supplier: { name: 'Wood Works' }, receipts: 4, onTimePercent: '100', rejectedPercent: '7.1' });
    expect((await c.ok(c.get('/procurement/receipts?search=DC-7'))).total).toBe(1);
  });
});
