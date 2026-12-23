import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

/** The item-wise reports put the largest amount first, by value: 10,000 comes before 900. */
let h: Harness;
let c: TestCompany;
let party: string;
const ids: string[] = [];

const dates = 'dateFrom=2026-04-01&dateTo=2027-03-31';
const names = (body: { data: Array<{ itemName: string }> }) => body.data.map((r) => r.itemName);

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
  party = (await c.ok(c.post('/masters/parties', { name: 'Both Ways', partyType: 'both', stateCode: '27' }))).id;
  for (const name of ['Alpha 900', 'Beta 10000', 'Gamma 2000']) ids.push(await c.item(name));
}, 60_000);
afterAll(() => h.close());

const lines = () => ['900', '10000', '2000'].map((rate, i) => ({ itemId: ids[i], quantity: '1', rate }));

describe('item-wise report order', () => {
  it('puts the best-selling item first', async () => {
    await c.ok(c.post('/sales/invoices', { date: '2026-06-01', customerId: party, lines: lines(), post: true, confirmed: true }));
    expect(names(await c.ok(c.get(`/reports/item-wise-sales?${dates}`)))).toEqual(['Beta 10000', 'Gamma 2000', 'Alpha 900']);
  });

  it('puts the most-bought item first', async () => {
    await c.ok(c.post('/purchase/bills', { date: '2026-06-01', supplierId: party, supplierBillNumber: 'B-1', lines: lines(), post: true, confirmed: true }));
    expect(names(await c.ok(c.get(`/reports/item-wise-purchases?${dates}`)))).toEqual(['Beta 10000', 'Gamma 2000', 'Alpha 900']);
  });
});
