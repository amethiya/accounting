import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { startHarness } from './helpers/specialist.js';
import type { Harness, TestCompany } from './helpers/specialist.js';

/** T-6501 to T-6503: extra party details, rules for each kind of entry, earlier prices and what a customer owes. */
let h: Harness;
let c: TestCompany;
let chair: string;
let customer: string;
let supplier: string;

const line = (rate: string, quantity = '1', over: object = {}) => ({ itemId: chair, quantity, rate, ...over });
const bill = (lines: object[], over: object = {}) => ({ date: '2025-06-10', customerId: customer, placeOfSupply: '27', lines, ...over });
const rules = async (body: object) => {
  const { version } = await c.ok(c.get('/settings'));
  return c.put('/settings/entry-rules', { expectedVersion: version, rules: body });
};
const draft = async (body: object, path = '/sales/invoices') => (await c.ok(c.post(path, body))).document;
const post = (doc: { id: string; version: number }, path = '/sales/invoices') => c.post(`${path}/${doc.id}/post`, { expectedVersion: doc.version, confirmed: true });
const sell = async (body: object) => {
  const doc = await draft(body);
  await c.ok(post(doc));
  return c.ok(c.get(`/sales/invoices/${doc.id}`));
};

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['second_units']);
  chair = await c.item('Chair', { saleRate: '100' });
  customer = (await c.ok(c.post('/masters/parties', { name: 'Asha Traders', partyType: 'customer', stateCode: '27', creditDays: 15, creditLimit: '5000' }))).id;
  supplier = (await c.ok(c.post('/masters/parties', { name: 'Wood House', partyType: 'supplier', stateCode: '27' }))).id;
}, 60_000);
afterAll(async () => h.close());

describe('more details on parties and ledgers', () => {
  it('keeps them, finds a party and a ledger by alias, and refuses numbers that cannot be real', async () => {
    const details = { alias: 'AT Pune', uin: '9917USA00001UNO', cin: 'U72200MH2009PTC123456', udyamNumber: 'UDYAM-MH-12-0012345', bankName: 'State Bank', bankAccountNumber: '501000123456', bankIfsc: 'SBIN0000123' };
    const saved = await c.ok(c.post('/masters/parties', { name: 'Ashok Timber', partyType: 'both', stateCode: '27', ...details }));
    expect(saved).toMatchObject(details);
    const found = await c.ok(c.get('/masters/parties?search=at%20pune'));
    expect(found.data.map((p: { id: string }) => p.id)).toEqual([saved.id]);
    expect(await c.ok(c.patch(`/masters/parties/${saved.id}`, { alias: null }))).toMatchObject({ alias: null, cin: details.cin });
    for (const wrong of [{ cin: '123' }, { uin: 'ABC' }, { udyamNumber: 'MH-1' }, { bankIfsc: 'SBI' }]) expect((await c.patch(`/masters/parties/${saved.id}`, wrong)).status, JSON.stringify(wrong)).toBe(400);

    const groups = await c.ok(c.get('/masters/ledger-groups?limit=100'));
    const group = groups.data.find((g: { name: string }) => /indirect expenses/i.test(g.name));
    const ledger = await c.ok(c.post('/masters/ledgers', { name: 'Tea and snacks', groupId: group.id, alias: 'Pantry' }));
    const ledgers = await c.ok(c.get('/masters/ledgers?search=pantry'));
    expect(ledgers.data.map((l: { id: string }) => l.id)).toEqual([ledger.id]);
  });
});

describe('rules for each kind of entry', () => {
  it('are saved for one kind only, and refuse a rule that is not its own', async () => {
    const saved = await c.ok(rules({ sales_invoice: { narrationRequired: true } }));
    expect(saved.entryRules.sales_invoice.narrationRequired).toBe(true);
    expect(saved.entryRules.purchase_bill.narrationRequired).toBe(false);
    expect((await c.put('/settings/entry-rules', { expectedVersion: 1, rules: {} })).status).toBe(409);
    expect((await rules({ no_such_entry: { narrationRequired: true } })).status).toBe(400);
  });

  it('stop a bill without narration and reference, but let the draft be saved', async () => {
    await c.ok(rules({ sales_invoice: { narrationRequired: true, referenceRequired: true } }));
    const doc = await draft(bill([line('100')]));
    const refused = await post(doc);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(refused.body)).toContain('ENTRY_NARRATION_REQUIRED');
    await c.ok(rules({ sales_invoice: { narrationRequired: true, referenceRequired: false, narrationText: 'Goods sold to {party} on {date}' } }));
    expect((await sell(bill([line('100')]))).notes).toBe('Goods sold to Asha Traders on 10-06-2025');
    await c.ok(rules({ sales_invoice: { narrationRequired: false, narrationText: null } }));
  });

  it('warn about, stop or allow a rate that is not the item’s own', async () => {
    const level = async (priceChange: string) => c.ok(rules({ sales_invoice: { priceChange } }));
    await level('stop');
    const doc = await draft(bill([line('90')]));
    expect(JSON.stringify((await post(doc)).body)).toContain('ENTRY_PRICE_CHANGED');
    await level('warn');
    expect(JSON.stringify((await c.ok(post(doc))).warnings)).toContain('ENTRY_PRICE_CHANGED');
    await level('allow');
  });

  it('compare a box with the price of a box', async () => {
    const nail = await c.item('Nail', { saleRate: '10', openingStock: '500', openingRate: '5', altUnit: 'BOX', altUnitFactor: '12' });
    await c.ok(rules({ sales_invoice: { priceChange: 'stop' } }));
    const box = (rate: string) => bill([{ itemId: nail, quantity: '2', unit: 'BOX', rate }]);
    expect(JSON.stringify((await post(await draft(box('10')))).body)).toContain('ENTRY_PRICE_CHANGED');
    await sell(box('120'));
    await c.ok(rules({ sales_invoice: { priceChange: 'allow' } }));
    expect((await c.ok(c.get(`/sales/price-history?itemId=${nail}&partyId=${customer}`))).last).toMatchObject({ rate: '120.0000', unit: 'BOX', unitFactor: '12' });
  });

  it('stop a customer who has gone over the limit or is late', async () => {
    await c.ok(rules({ sales_invoice: { creditLimit: 'stop', overdue: 'warn' } }));
    const big = await draft(bill([line('9000')]));
    expect(JSON.stringify((await post(big)).body)).toContain('ENTRY_CREDIT_LIMIT');
    await c.ok(rules({ sales_invoice: { creditLimit: 'warn', overdue: 'stop' } }));
    expect(JSON.stringify((await post(big)).body)).toContain('ENTRY_CUSTOMER_OVERDUE');
    await c.ok(rules({ sales_invoice: { overdue: 'allow' } }));
    expect((await post(big)).status).toBe(200);
  });

  it('stop stock going below zero', async () => {
    await c.ok(rules({ sales_invoice: { negativeStock: 'stop' } }));
    const doc = await draft(bill([line('100', '500')]));
    expect(JSON.stringify((await post(doc)).body)).toContain('ENTRY_STOCK_SHORT');
    await c.ok(rules({ sales_invoice: { negativeStock: 'warn' } }));
  });

  it('apply to a hand-written voucher, and never to the one a bill makes', async () => {
    await c.ok(rules({ manual_voucher: { narrationRequired: true } }));
    const [cash, tea] = [await c.ledgerId('Cash'), await c.ledgerId('Staff Welfare & Employee Benefits')];
    const voucher = (over: object = {}) => ({ type: 'journal', date: '2025-06-01', post: true, lines: [{ ledgerId: tea, debit: '500.00', credit: '0.00' }, { ledgerId: cash, debit: '0.00', credit: '500.00' }], ...over });
    expect((await c.post('/accounting/vouchers', voucher())).body.error?.reason).toBe('ENTRY_NARRATION_REQUIRED');
    await c.ok(c.post('/accounting/vouchers', voucher({ post: false })));
    await c.ok(c.post('/accounting/vouchers', voucher({ narration: 'Tea for the team' })));
    await sell(bill([line('100')]));
    await c.ok(rules({ manual_voucher: { narrationRequired: false } }));
  });
});

describe('earlier prices and what a customer owes', () => {
  it('gives the last rate of this customer and the latest bills of everybody', async () => {
    const other = (await c.ok(c.post('/masters/parties', { name: 'Other', partyType: 'customer', stateCode: '27' }))).id;
    await sell(bill([line('120')], { date: '2025-07-01' }));
    await sell(bill([line('150')], { date: '2025-07-05', customerId: other }));
    const prices = await c.ok(c.get(`/sales/price-history?itemId=${chair}&partyId=${customer}`));
    expect(prices.last).toMatchObject({ rate: '120.0000', partyName: 'Asha Traders' });
    expect(prices.rows[0]).toMatchObject({ partyName: 'Other' });
    expect((await c.ok(c.get(`/sales/price-history?itemId=${chair}`))).last).toBeNull();
  });

  it('adds up what is late', async () => {
    const standing = await c.ok(c.get(`/sales/customer-standing?customerId=${customer}`));
    expect(standing).toMatchObject({ creditLimit: '5000.00', creditDays: 15, oldestDueDate: '2025-06-25' });
    expect(standing.overdueCount).toBeGreaterThan(3);
    expect(Number(standing.overdueAmount)).toBeLessThanOrEqual(Number(standing.outstanding));
  });

  it('gives what an item cost before', async () => {
    const doc = await draft({ date: '2025-06-10', supplierId: supplier, supplierBillNumber: 'W-1', supplierBillDate: '2025-06-10', placeOfSupply: '27', lines: [line('60', '5')] }, '/purchase/bills');
    await c.ok(post(doc, '/purchase/bills'));
    expect((await c.ok(c.get(`/purchase/price-history?itemId=${chair}&partyId=${supplier}`))).last).toMatchObject({ rate: '60.0000', partyName: 'Wood House' });
  });
});
