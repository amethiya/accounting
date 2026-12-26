import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

/** T-6803: market yard. */
let h: Harness;
let c: TestCompany;
let [wheat, farmer, trader, other] = ['', '', '', ''];
let lot: { id: string; version: number; sales: { id: string; version: number; buyer: { name: string } }[] };
const party = async (name: string, partyType: string) => (await c.ok(c.post('/masters/parties', { name, partyType, stateCode: '27' }))).id as string;
const charge = (over: object) => c.ok(c.post('/market-yard/charges', { name: 'Commission', side: 'buyer', basis: 'percent', rate: '2', treatment: 'income', ...over }));
const lotBody = (over: object = {}) => ({ date: '2025-04-10', sellerId: farmer, itemId: wheat, bags: 100, weight: '5000', ...over });
const sale = (over: object = {}) => ({ date: '2025-04-10', buyerId: trader, bags: 60, weight: '3010', rate: '2400', ratePerKg: 100, version: lot.version, ...over });
const bill = (side: string, partyId: string, saleIds: string[], over: object = {}) => ({ side, partyId, date: '2025-04-11', saleIds, ...over });

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['market_yard']);
  const [nil] = await c.sql<{ id: string }>(`SELECT id FROM tax_rates WHERE company_id = $1 AND rate = 0 AND status = 'active' LIMIT 1`, [c.id]);
  wheat = await c.item('Wheat', { hsnCode: '100199', unit: 'KGS', taxRateId: nil?.id ?? null });
  farmer = await party('Ramesh Farmer', 'supplier');
  trader = await party('Gupta Traders', 'customer');
  other = await party('Shah Traders', 'customer');
}, 60_000);
afterAll(() => h.close());

describe('market yard', () => {
  it('is closed while the feature is off', async () => {
    const off = await h.company([]);
    expect((await off.get('/market-yard/lots')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
  });

  it('keeps the charges the user sets, each with its own account', async () => {
    expect(await charge({})).toMatchObject({ rate: '2', ledger: { name: 'Commission' } });
    await charge({ name: 'Market fee', rate: '1', treatment: 'payable' });
    await charge({ name: 'Labour', side: 'seller', basis: 'per_bag', rate: '5', treatment: 'payable' });
    await charge({ name: 'Weighing', side: 'seller', basis: 'per_quintal', rate: '3' });
    expect((await c.post('/market-yard/charges', { name: 'Too much', side: 'buyer', basis: 'percent', rate: '101', treatment: 'income' })).body.error.fieldIssues).toHaveProperty('rate');
    expect((await c.post('/market-yard/charges', { name: 'Wrong side', side: 'buyer', basis: 'fixed', rate: '1', treatment: 'income', ledgerId: await c.ledgerId('Cash') })).body.error.fieldIssues).toEqual({ ledgerId: [{ code: 'NOT_ALLOWED' }] });
    expect((await c.post('/market-yard/charges', { name: 'commission', side: 'buyer', basis: 'fixed', rate: '1', treatment: 'income' })).body.error.reason).toBe('MODULE_NAME_TAKEN');
  });

  it('refuses goods that carry GST', async () => {
    const taxed = await c.item('Chair');
    expect((await c.post('/market-yard/lots', lotBody({ itemId: taxed }))).body.error).toMatchObject({ reason: 'YARD_ITEM_TAXED', params: { item: 'Chair' } });
  });

  it('sells one arrival to several buyers, never more bags than came in', async () => {
    lot = await c.ok(c.post('/market-yard/lots', lotBody()));
    expect(lot).toMatchObject({ code: 'LOT-00001', status: 'open' });
    lot = await c.ok(c.post(`/market-yard/lots/${lot.id}/sales`, sale()));
    expect(lot).toMatchObject({ soldBags: 60, soldAmount: '72240.00', status: 'open' });
    expect((await c.post(`/market-yard/lots/${lot.id}/sales`, sale({ bags: 41 }))).body.error).toMatchObject({ reason: 'YARD_LOT_SHORT', params: { available: '40' } });
    expect((await c.post(`/market-yard/lots/${lot.id}/sales`, sale({ date: '2025-04-09' }))).body.error.fieldIssues).toHaveProperty('date');
    lot = await c.ok(c.post(`/market-yard/lots/${lot.id}/sales`, sale({ buyerId: other, bags: 40, weight: '2000', rate: '500', ratePerKg: 20 })));
    expect(lot).toMatchObject({ status: 'sold', soldAmount: '122240.00' });
    expect((await c.ok(c.get('/market-yard/lots?status=sold'))).total).toBe(1);
  });

  it('bills the buyer: goods, commission and market fee', async () => {
    const mine = lot.sales.find((s) => s.buyer.name === 'Gupta Traders')!;
    const preview = await c.ok(c.post('/market-yard/bills/preview', bill('buyer', trader, [mine.id])));
    expect(preview).toMatchObject({ goods: '72240.00', chargesTotal: '2167.20', total: '74407.20', charges: [{ name: 'Commission', amount: '1444.80' }, { name: 'Market fee', amount: '722.40' }] });
    const made = await c.ok(c.post('/market-yard/bills', bill('buyer', trader, [mine.id])));
    expect(made).toMatchObject({ code: 'YB-00001', total: '74407.20', sales: [{ lot: { code: 'LOT-00001' } }] });
    expect(await c.balance('Gupta Traders')).toBe('74407.20');
    expect(await c.balance('Market Yard Goods')).toBe('-72240.00');
    expect(await c.balance('Commission')).toBe('-1444.80');
    expect((await c.post('/market-yard/bills', bill('buyer', trader, [mine.id]))).body.error.fieldIssues).toHaveProperty('saleIds');
    expect((await c.post(`/market-yard/sales/${mine.id}/void`, { reason: 'x', version: mine.version + 1 })).body.error).toMatchObject({ reason: 'YARD_SALE_BILLED', params: { code: 'YB-00001' } });
  });

  it('settles the seller after charges, and the in-between account comes back to nothing', async () => {
    const [second] = (await c.ok(c.get(`/market-yard/unbilled?side=buyer&partyId=${other}`))).data;
    const waived = await c.ok(c.post('/market-yard/bills', bill('buyer', other, [second.id], { charges: [] })));
    expect(waived).toMatchObject({ code: 'YB-00002', total: '50000.00', charges: [] });
    const settled = await c.ok(c.post('/market-yard/bills', bill('seller', farmer, lot.sales.map((s) => s.id), { note: 'Paid later' })));
    // 100 bags at 5 and 50.10 quintals at 3.
    expect(settled).toMatchObject({ code: 'YS-00001', goods: '122240.00', chargesTotal: '650.30', total: '121589.70', weight: '5010' });
    expect(await c.balance('Ramesh Farmer')).toBe('-121589.70');
    expect(await c.balance('Market Yard Goods')).toBe('0.00');
    expect(await c.outOfBalance()).toBe('0.00');
    expect((await c.ok(c.get('/market-yard/parties?side=seller'))).data).toMatchObject([{ party: { name: 'Ramesh Farmer' }, unbilledCount: 0, balance: '-121589.70' }]);
  });

  it('refuses charges above the value of the goods, and an unknown charge', async () => {
    let small = await c.ok(c.post('/market-yard/lots', lotBody({ bags: 0, weight: '10' })));
    expect((await c.post(`/market-yard/lots/${small.id}/sales`, { ...sale(), bags: 0, weight: '11', version: small.version })).body.error.params).toEqual({ available: '10 kg' });
    small = await c.ok(c.post(`/market-yard/lots/${small.id}/sales`, { ...sale(), bags: 0, weight: '10', rate: '1', ratePerKg: 1, version: small.version }));
    const { data } = await c.ok(c.get('/market-yard/charges'));
    const weighing = data.find((x: { name: string }) => x.name === 'Weighing');
    const ids = small.sales.map((s: { id: string }) => s.id);
    expect((await c.post('/market-yard/bills', bill('seller', farmer, ids, { charges: [{ chargeId: weighing.id, rate: '900' }] }))).body.error.reason).toBe('YARD_CHARGES_TOO_HIGH');
    expect((await c.post('/market-yard/bills', bill('buyer', trader, ids, { charges: [{ chargeId: weighing.id, rate: '1' }] }))).body.error.fieldIssues).toHaveProperty('charges');
    expect((await c.post(`/market-yard/lots/${small.id}/void`, { reason: 'x', version: small.version })).body.error.reason).toBe('YARD_LOT_HAS_SALES');
    small = await c.ok(c.post(`/market-yard/sales/${small.sales[0].id}/void`, { reason: 'Wrong buyer', version: small.sales[0].version }));
    expect(small).toMatchObject({ status: 'open', soldWeight: '0', sales: [] });
    expect((await c.ok(c.post(`/market-yard/lots/${small.id}/void`, { reason: 'Taken back', version: small.version }))).status).toBe('voided');
  });

  it('lists the period with the market fee to pay, and frees the goods of a cancelled bill', async () => {
    const r = await c.ok(c.get('/market-yard/register?from=2025-04-01&to=2025-04-30'));
    expect(r).toMatchObject({ totals: { bags: 100, weight: '5010', amount: '122240.00' }, cut: false });
    expect(r.charges.find((x: { name: string }) => x.name === 'Market fee')).toMatchObject({ treatment: 'payable', amount: '722.40' });
    const [first] = (await c.ok(c.get('/market-yard/bills?side=buyer&search=gupta'))).data;
    const gone = await c.ok(c.post(`/market-yard/bills/${first.id}/void`, { reason: 'Wrong rate', version: first.version }));
    expect(gone).toMatchObject({ voided: true, voidReason: 'Wrong rate', sales: [] });
    expect(await c.balance('Gupta Traders')).toBe('0.00');
    expect((await c.ok(c.get(`/market-yard/unbilled?side=buyer&partyId=${trader}`))).data).toHaveLength(1);
    expect((await c.post(`/market-yard/bills/${first.id}/void`, { reason: 'again', version: gone.version })).body.error.reason).toBe('MODULE_STATE_INVALID');
  });
});
