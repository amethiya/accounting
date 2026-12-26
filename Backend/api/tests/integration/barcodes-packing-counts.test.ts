import { ean13CheckDigit, isEan13 } from '@books/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type Reply, type TestCompany } from './helpers/specialist.js';

/** T-6604, T-6605, T-6607: scanning, packing material and the counting sheet. */
let h: Harness;
let c: TestCompany;
let customer: string;

const refusal = async (reply: Promise<Reply>) => (await reply).body.error;
const lookup = (code: string) => c.get(`/inventory/barcodes/lookup?code=${encodeURIComponent(code)}`);
const label = (body: string) => body + ean13CheckDigit(body);
const onHand = async (itemId: string) => Number((await c.ok(c.get(`/inventory/stock?itemIds=${itemId}`))).items[0].quantity);
const sell = async (lines: object[]) => {
  const doc = (await c.ok(c.post('/sales/invoices', { date: '2026-06-10', customerId: customer, lines }))).document;
  return (await c.ok(c.post(`/sales/invoices/${doc.id}/post`, { expectedVersion: doc.version, confirmed: true }))).document;
};

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['inventory', 'multi_godown', 'barcodes', 'packing_material', 'second_units', 'pos']);
  customer = (await c.ok(c.post('/masters/parties', { name: 'Walk Inn', partyType: 'customer', stateCode: '27' }))).id;
}, 60_000);
afterAll(() => h.close());

describe('barcodes', () => {
  let milk: string;
  let cheese: string;
  beforeAll(async () => {
    milk = await c.item('Milk', { barcode: 'MILK-1', altUnit: 'BOX', altUnitFactor: '24', altBarcode: 'MILK-24' });
    cheese = await c.item('Cheese', { code: '42', unit: 'KGS', saleRate: '500' });
  });

  it('tells the piece from the box', async () => {
    expect(await c.ok(lookup('MILK-1'))).toMatchObject({ kind: 'piece', unit: 'NOS', unitFactor: '1', quantity: '1', item: { id: milk } });
    expect(await c.ok(lookup('MILK-24'))).toMatchObject({ kind: 'box', unit: 'BOX', unitFactor: '24', quantity: '1' });
    expect(await refusal(lookup('NOPE'))).toMatchObject({ reason: 'INVENTORY_BARCODE_NOT_FOUND', params: { code: 'NOPE' } });
  });

  it('reads the weight or the price on a scale label', async () => {
    const code = label('210004201250');
    expect((await lookup(code)).status).toBe(404);
    const settings = { scaleEnabled: true, scalePrefix: '21', itemDigits: 5, valueDigits: 5, valueKind: 'weight', valueDecimals: 3, version: 0 };
    const saved = await c.ok(c.put('/inventory/barcodes/settings', settings));
    expect(await c.ok(lookup(code))).toMatchObject({ kind: 'scale', quantity: '1.25', unit: 'KGS', item: { id: cheese } });
    expect((await lookup(code.slice(0, 12) + ((Number(code[12]) + 1) % 10))).status).toBe(404);
    // 737.50 printed; 500 a kilo and 18 % GST make 590, so it weighed 1.25.
    await c.ok(c.put('/inventory/barcodes/settings', { ...settings, valueKind: 'price', valueDecimals: 1, version: saved.version }));
    expect(await c.ok(lookup(label('210004207375')))).toMatchObject({ quantity: '1.25' });
    expect((await c.put('/inventory/barcodes/settings', { ...settings, version: saved.version })).status).toBe(409);
    expect((await refusal(c.put('/inventory/barcodes/settings', { ...settings, itemDigits: 6, version: saved.version + 1 }))).fields).toHaveProperty('valueDigits');
  });

  it('are found at the shop counter too: a box is 24 pieces, a scale label its weight', async () => {
    const counter = (search: string) => c.ok(c.get(`/pos/items?search=${search}`));
    expect(await counter('MILK-1')).toMatchObject({ exact: milk, quantity: '1' });
    expect(await counter('MILK-24')).toMatchObject({ exact: milk, quantity: '24', items: [{ id: milk }] });
    expect(await counter(label('210004207375'))).toMatchObject({ exact: cheese, quantity: '1.25' });
    expect(await counter('Milk')).toMatchObject({ exact: null, items: [{ id: milk }] });
  });

  it('gives a number to goods that came without one, once', async () => {
    const [a, b] = [await c.item('Loose nails'), await c.item('Loose screws')];
    const first = (await c.ok(c.post('/inventory/barcodes/numbers', { itemIds: [a, b, milk] }))).items;
    const codes = new Map(first.map((i: { id: string; barcode: string }) => [i.id, i.barcode]));
    expect(codes.get(milk)).toBe('MILK-1');
    expect(isEan13(codes.get(a) as string)).toBe(true);
    expect(codes.get(a)).not.toBe(codes.get(b));
    expect((await c.ok(c.post('/inventory/barcodes/numbers', { itemIds: [a] }))).items).toEqual([{ id: a, barcode: codes.get(a) }]);
  });
});

describe('packing material', () => {
  let shirt: string;
  let box: string;
  let tape: string;
  beforeAll(async () => {
    shirt = await c.item('Shirt', { openingStock: '100' });
    box = await c.item('Carton', { openingStock: '50', reorderLevel: '48' });
    tape = await c.item('Tape', { unit: 'MTR', openingStock: '100' });
  });

  it('goes out with the goods, whole boxes at a time, and comes back when the invoice is cancelled', async () => {
    const materials = [
      { materialItemId: box, quantity: '1', perQuantity: '10' },
      { materialItemId: tape, quantity: '0.5', perQuantity: '1', roundUp: false },
    ];
    await c.ok(c.put(`/inventory/packing/items/${shirt}`, { materials }));
    expect((await c.ok(c.get('/inventory/packing'))).data).toMatchObject([{ item: { name: 'Shirt' }, materials: [{ material: { name: 'Carton' } }, { roundUp: false }] }]);

    const sold = await sell([{ itemId: shirt, quantity: '12', rate: '100' }, { itemId: shirt, quantity: '3', rate: '90' }]);
    expect([await onHand(shirt), await onHand(box), await onHand(tape)]).toEqual([85, 48, 92.5]);
    const { rows } = await c.ok(c.get('/inventory/packing/usage?from=2026-06-01&to=2026-06-30'));
    expect(rows).toMatchObject([{ material: { name: 'Carton' }, used: '2.0000', low: true }, { used: '7.5000', low: false }]);

    await c.ok(c.post(`/sales/invoices/${sold.id}/void`, { expectedVersion: sold.version, reason: 'Wrong customer' }));
    expect([await onHand(shirt), await onHand(box), await onHand(tape)]).toEqual([100, 50, 100]);
  });

  it('refuses goods packed in themselves', async () => {
    expect(await refusal(c.put(`/inventory/packing/items/${shirt}`, { materials: [{ materialItemId: shirt, quantity: '1' }] }))).toMatchObject({ reason: 'INVENTORY_PACKING_ITEM_INVALID' });
  });
});

describe('the counting sheet', () => {
  let pen: string;
  let book: string;
  let store: string;
  beforeAll(async () => {
    pen = await c.item('Pen', { openingStock: '20', barcode: 'PEN', altUnit: 'BOX', altUnitFactor: '10', altBarcode: 'PEN-10' });
    book = await c.item('Notebook', { openingStock: '5' });
    store = (await c.ok(c.get('/inventory/godowns'))).data.find((g: { isDefault: boolean }) => g.isDefault).id;
  });

  it('counts by hand and by scanning, and puts only the differences into a draft adjustment', async () => {
    let sheet = await c.ok(c.post('/inventory/counts', { date: '2026-06-20', fill: 'empty', note: 'Half-year count' }));
    expect(sheet).toMatchObject({ items: 0, godown: { id: store }, status: 'open' });
    expect(await refusal(c.post(`/inventory/counts/${sheet.id}/finish`, { version: sheet.version }))).toMatchObject({ reason: 'INVENTORY_COUNT_NOTHING_COUNTED' });
    await c.ok(c.post(`/inventory/counts/${sheet.id}/scan`, { code: 'PEN-10' }));
    expect(await c.ok(c.post(`/inventory/counts/${sheet.id}/scan`, { code: 'PEN' }))).toMatchObject({ added: '1', line: { counted: '11.0000', book: '20.0000', difference: '-9.0000' } });
    const tape = await c.item('Uncounted glue', { openingStock: '7' });
    sheet = await c.ok(c.post(`/inventory/counts/${sheet.id}/items`, { itemIds: [book, tape] }));
    const lineOf = (id: string) => sheet.lines.find((l: { item: { id: string } }) => l.item.id === id);
    const count = (id: string, counted: string | null) => c.patch(`/inventory/counts/${sheet.id}/lines`, { version: sheet.version, lines: [{ id: lineOf(id).id, counted }] });
    const stale = { ...sheet };
    sheet = await c.ok(count(book, '8'));
    expect((await c.patch(`/inventory/counts/${sheet.id}/lines`, { version: stale.version, lines: [{ id: lineOf(pen).id, counted: '1' }] })).status).toBe(409);

    const done = await c.ok(c.post(`/inventory/counts/${sheet.id}/finish`, { version: sheet.version }));
    expect(done).toMatchObject({ status: 'done', counted: 2, items: 3, adjustment: { status: 'draft' } });
    const adjustment = await c.ok(c.get(`/inventory/adjustments/${done.adjustment.id}`));
    expect(adjustment.lines).toMatchObject([
      { item: { name: 'Pen' }, direction: 'out', quantity: '9.0000', reason: 'physical_count' },
      { item: { name: 'Notebook' }, direction: 'in', quantity: '3.0000' },
    ]);
    // Nothing moved yet: that waits for the adjustment to be posted.
    expect(await onHand(pen)).toBe(20);
    await c.ok(c.post(`/inventory/adjustments/${adjustment.id}/post`, { expectedVersion: adjustment.version }));
    expect([await onHand(pen), await onHand(book), await onHand(tape)]).toEqual([11, 8, 7]);
    expect((await c.ok(c.get(`/inventory/counts/${sheet.id}`))).lines[0]).toMatchObject({ book: '20.0000', difference: '-9.0000' });
    expect(await refusal(c.post(`/inventory/counts/${sheet.id}/scan`, { code: 'PEN' }))).toMatchObject({ reason: 'INVENTORY_COUNT_CLOSED' });
  });

  it('makes no adjustment when everything is right', async () => {
    const sheet = await c.ok(c.post('/inventory/counts', { date: '2026-06-25', fill: 'in_stock', godownId: store }));
    const right = await c.ok(c.patch(`/inventory/counts/${sheet.id}/lines`, { version: sheet.version, lines: sheet.lines.map((l: { id: string; book: string }) => ({ id: l.id, counted: l.book })) }));
    expect(await c.ok(c.post(`/inventory/counts/${sheet.id}/finish`, { version: right.version }))).toMatchObject({ status: 'done', adjustment: null });
    const other = await c.ok(c.post('/inventory/counts', { date: '2026-06-25' }));
    expect(await c.ok(c.post(`/inventory/counts/${other.id}/discard`, { version: other.version }))).toMatchObject({ status: 'discarded' });
    expect((await c.ok(c.get('/inventory/counts?status=done'))).total).toBe(2);
  });
});

it('keeps barcodes and packing behind their switches', async () => {
  const plain = await h.company(['inventory']);
  expect((await refusal(plain.get('/inventory/barcodes/lookup?code=1'))).reason).toBe('MODULE_FEATURE_DISABLED');
  expect((await refusal(plain.get('/inventory/packing'))).reason).toBe('MODULE_FEATURE_DISABLED');
});
