import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

let h: Harness;
let c: TestCompany;
let pen: string;
let mug: string;
let bank: string;
let regular: string;
let shift: { id: string };
let sale: { id: string; number: string; lines: Array<{ id: string }> };

const line = (itemId: string, quantity: string, over: object = {}) => ({ itemId, quantity, ...over });
const sell = (lines: object[], total: string, tenders: Array<[string, string]>, over: object = {}) =>
  c.post('/pos/sales', { clientRef: randomUUID(), lines, total, tenders: tenders.map(([method, amount]) => ({ method, amount })), ...over });
const reason = async (r: Promise<{ body: { error: { reason: string } } }>) => (await r).body.error.reason;
const stock = async (item: string) => Number((((await c.ok(c.get('/inventory/stock?pageSize=100'))).items as Array<{ itemId: string; quantity: string }>).find((r) => r.itemId === item))?.quantity ?? 0);

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['pos', 'inventory']);
  pen = await c.item('Pen', { code: '8901', saleRate: '100', openingStock: '50', openingStockRate: '60' });
  mug = await c.item('Mug', { saleRate: '200' });
  regular = (await c.ok(c.post('/masters/parties', { name: 'Asha Stores', partyType: 'customer', stateCode: '27' }))).id;
  await c.ok(c.post('/masters/bank-accounts', { name: 'City Bank', bankName: 'City Bank', accountNumber: '123456789012', ifsc: 'HDFC0001234' }));
  bank = await c.ledgerId('City Bank');
}, 60_000);
afterAll(() => h.close());

describe('the counter', () => {
  it('is closed while the feature is off, and needs a shift', async () => {
    expect(await reason((await h.company([])).get('/pos/counter'))).toBe('MODULE_FEATURE_DISABLED');
    expect(await c.ok(c.get('/pos/counter'))).toMatchObject({ shift: null, methods: ['cash'], ready: true });
    expect(await reason(sell([line(pen, '1')], '118', [['cash', '118']]))).toBe('POS_SHIFT_REQUIRED');
  });

  it('keeps settings, and only a cash account as the drawer', async () => {
    const cash = (await c.ok(c.get('/pos/settings'))).cashLedgerId as string;
    const body = { cashLedgerId: cash, upiLedgerId: bank, cardLedgerId: null, maxDiscountPercent: '10', receiptNote: 'Thank you' };
    expect(Object.keys((await c.put('/pos/settings', { ...body, cashLedgerId: bank })).body.error.fieldIssues)).toEqual(['cashLedgerId']);
    expect(await c.ok(c.put('/pos/settings', body))).toEqual(body);
    expect((await c.ok(c.get('/pos/counter'))).methods).toEqual(['cash', 'upi']);
  });

  it('opens one shift for a person', async () => {
    shift = await c.ok(c.post('/pos/shifts', { openingCash: '500' }));
    expect(shift).toMatchObject({ code: 'SH-00001', openingCash: '500.00', expectedCash: '500.00', closedAt: null });
    expect(await reason(c.post('/pos/shifts', { openingCash: '0' }))).toBe('POS_SHIFT_OPEN');
  });

  it('finds an item by the code a scanner types', async () => {
    expect(await c.ok(c.get('/pos/items?search=8901'))).toMatchObject({ exact: pen, items: [{ name: 'Pen', rate: '100', taxRate: '18' }] });
    expect((await c.ok(c.get('/pos/items?search=mu'))).exact).toBeNull();
  });
});

describe('a sale', () => {
  it('is priced by the server and paid two ways, with change from cash', async () => {
    const lines = [line(pen, '2'), line(mug, '1', { discountPercent: '10' })];
    expect(await c.ok(c.post('/pos/quote', { lines }))).toMatchObject({ total: '448.00', taxable: '380.00', tax: '68.40', discount: '20.00', roundOff: '-0.40' });
    sale = await c.ok(sell(lines, '448', [['upi', '300'], ['cash', '200']]));
    expect(sale).toMatchObject({
      kind: 'sale', customer: 'Walk-in customer', total: '448.00', cashReceived: '200.00', change: '52.00', onAccount: '0.00', canUndo: true, receiptNote: 'Thank you', shop: { gstin: '27AAPFU0939F1ZV' },
      tenders: [{ method: 'cash', amount: '148.00' }, { method: 'upi', amount: '300.00' }], methods: ['cash', 'upi'], lines: [{ returnable: '2' }, { returnable: '1', discount: '20.00' }],
    });
    expect(await stock(pen)).toBe(48);
    expect(await c.balance('City Bank')).toBe('300.00');
    expect(await c.balance('Walk-in customer')).toBe('0.00');
    expect(await c.outOfBalance()).toBe('0.00');
  });

  it('is made once when it is sent twice', async () => {
    const clientRef = randomUUID();
    const first = await c.ok(sell([line(pen, '1')], '118', [['cash', '118']], { clientRef }));
    const again = await c.ok(sell([line(pen, '1')], '118', [['cash', '118']], { clientRef }));
    expect(again.id).toBe(first.id);
    expect(await stock(pen)).toBe(47);
  });

  it('refuses a changed total, a short payment, an unset way of paying, and leaves nothing behind', async () => {
    const lines = [line(pen, '1')];
    expect(await reason(sell(lines, '100', [['cash', '100']]))).toBe('POS_TOTAL_CHANGED');
    expect(await reason(sell(lines, '118', [['cash', '100']]))).toBe('POS_PAYMENT_SHORT');
    expect(await reason(sell(lines, '118', [['cash', '100']], { payLater: true }))).toBe('POS_PAYMENT_SHORT');
    expect(await reason(sell(lines, '118', [['upi', '119']]))).toBe('POS_PAYMENT_OVER');
    expect(await reason(sell(lines, '118', [['card', '118']]))).toBe('POS_METHOD_OFF');
    expect(await stock(pen)).toBe(47);
    expect((await c.ok(c.get('/pos/sales'))).total).toBe(2);
  });

  it('puts the rest on a known customer’s account', async () => {
    expect(await c.ok(sell([line(pen, '1')], '118', [['cash', '18']], { customerId: regular, payLater: true }))).toMatchObject({ customer: 'Asha Stores', onAccount: '100.00' });
    expect(await c.balance('Asha Stores')).toBe('100.00');
  });
});

describe('returns and undo', () => {
  it('takes goods back, refunds the money and allows no more than was sold', async () => {
    const back = (quantity: string) => c.post(`/pos/sales/${sale.id}/return`, { clientRef: randomUUID(), method: 'cash', reason: 'Broken', lines: [{ lineId: sale.lines[0]!.id, quantity }] });
    expect(await c.ok(back('1'))).toMatchObject({ kind: 'return', total: '118.00', original: { number: sale.number }, tenders: [{ method: 'cash', amount: '118.00' }], reason: 'Broken' });
    expect(await stock(pen)).toBe(47);
    expect(await reason(back('2'))).toBe('SALES_CREDIT_NOTE_EXCEEDS_INVOICE');
    expect((await c.ok(c.get(`/pos/sales/${sale.id}`))).lines[0].returnable).toBe('1');
  });

  it('undoes a mistaken sale with its money and stock', async () => {
    const wrong = await c.ok(sell([line(pen, '10')], '1180', [['upi', '1180']]));
    expect(await c.ok(c.post(`/pos/sales/${wrong.id}/undo`, { reason: 'Wrong item' }))).toMatchObject({ undone: true, canUndo: false });
    expect(await c.balance('City Bank')).toBe('300.00');
    expect(await stock(pen)).toBe(47);
    expect(await reason(c.post(`/pos/sales/${sale.id}/undo`, { reason: 'Returned already' }))).toBe('SALES_DOCUMENT_HAS_DEPENDENTS');
  });
});

describe('closing the drawer', () => {
  it('moves cash to the bank and counts it out of the drawer', async () => {
    // 500 + 148 + 118 + 18 - 118 = 666, less 400 taken to the bank.
    expect(await c.ok(c.post(`/pos/shifts/${shift.id}/cash`, { direction: 'out', ledgerId: bank, amount: '400' }))).toMatchObject({ expectedCash: '266.00', sales: 3, returns: 1, cashMoves: [{ ledger: 'City Bank', amount: '400.00' }] });
    expect(await c.balance('City Bank')).toBe('700.00');
  });

  it('flags a difference, and writes it to the books only when it is accepted', async () => {
    const closed = await c.ok(c.post(`/pos/shifts/${shift.id}/close`, { countedCash: '250' }));
    expect(closed).toMatchObject({ expectedCash: '266.00', countedCash: '250.00', difference: '-16.00', settled: false });
    expect((await c.ok(c.get('/pos/shifts?show=differences'))).total).toBe(1);
    expect(await reason(c.post(`/pos/sales/${sale.id}/undo`, { reason: 'Late' }))).toBe('MODULE_STATE_INVALID');
    expect(await c.ok(c.post(`/pos/shifts/${shift.id}/settle`, { reason: 'Change given wrongly' }))).toMatchObject({ settled: true });
    expect(await c.balance('Cash Short and Excess')).toBe('16.00');
    expect(await reason(c.post(`/pos/shifts/${shift.id}/settle`, { reason: 'Again' }))).toBe('MODULE_STATE_INVALID');
    expect(await c.outOfBalance()).toBe('0.00');
  });

  it('reports what was sold and how it was paid', async () => {
    const day = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    expect(await c.ok(c.get(`/pos/report?from=${day}&to=${day}`))).toMatchObject({
      sales: 3, salesTotal: '684.00', returns: 1, returnsTotal: '118.00', onAccount: '100.00',
      byMethod: [{ method: 'cash', amount: '166.00' }, { method: 'upi', amount: '300.00' }],
      topItems: [{ item: { name: 'Pen' }, quantity: '3' }, { item: { name: 'Mug' }, quantity: '1' }],
      openDifferences: { count: 0 },
    });
  });
});

describe('a company that reviews its invoices', () => {
  it('is told so before the drawer opens, not at the first sale', async () => {
    const other = await h.company(['pos']);
    await other.sql(`UPDATE company_settings SET review_policy = 'internal' WHERE company_id = $1`, [other.id]);
    const r = await other.post('/pos/shifts', { openingCash: '0' });
    expect(r.status).toBe(409);
    expect(r.body.error.reason).toBe('POS_REVIEW_ON');
  });

  it('cannot post them from the counter', async () => {
    const other = await h.company(['pos']);
    const item = await other.item('Pen', { saleRate: '100' });
    await other.ok(other.post('/pos/shifts', { openingCash: '0' }));
    await other.sql(`UPDATE company_settings SET review_policy = 'internal' WHERE company_id = $1`, [other.id]);
    const r = await other.post('/pos/sales', { clientRef: randomUUID(), lines: [line(item, '1')], total: '118', tenders: [{ method: 'cash', amount: '118' }] });
    expect(r.body.error.reason).toBe('REVIEW_SUBMISSION_REQUIRED');
  });
});
