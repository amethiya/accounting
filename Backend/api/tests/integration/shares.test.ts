import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

/** T-6802: share accounts. */
let h: Harness;
let c: TestCompany;
let [bank, broker, tata, infy] = ['', '', '', ''];
const trade = (over: object) => ({ scripId: tata, portfolio: 'investment', date: '2025-04-10', ...over });
const post = (over: object) => c.post('/shares/trades', trade(over));
const make = (over: object) => c.ok(post(over));
const undo = (t: { id: string; version: number }) => c.post(`/shares/trades/${t.id}/undo`, { reason: 'Entered wrongly', version: t.version });
const holding = async (scripId = tata) => (await c.ok(c.get(`/shares/holdings?scripId=${scripId}`))).data;

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['share_accounts']);
  bank = await c.ledgerId('Cash');
  broker = (await c.ok(c.post('/masters/parties', { name: 'Zed Broking', partyType: 'supplier', stateCode: '27' }))).id;
}, 60_000);
afterAll(() => h.close());

describe('shares', () => {
  it('is closed while the feature is off', async () => {
    const off = await h.company([]);
    expect((await off.get('/shares/holdings')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
  });

  it('adds companies with the usual long-term period and checks the ISIN', async () => {
    const made = await c.ok(c.post('/shares/scrips', { name: 'Tata Motors', symbol: 'TATAMOTORS', isin: 'ine155a01022', kind: 'listed' }));
    expect(made).toMatchObject({ isin: 'INE155A01022', longTermMonths: 12, price: null });
    tata = made.id;
    const other = await c.ok(c.post('/shares/scrips', { name: 'Village Mills', kind: 'unlisted' }));
    expect(other.longTermMonths).toBe(24);
    infy = other.id;
    expect((await c.post('/shares/scrips', { name: 'Bad', kind: 'listed', isin: 'ABC' })).body.error.fieldIssues).toHaveProperty('isin');
    expect((await c.post('/shares/scrips', { name: 'TATA motors', kind: 'listed' })).body.error.reason).toBe('MODULE_NAME_TAKEN');
  });

  it('posts a purchase at cost with charges, and keeps the transaction tax apart', async () => {
    const t = await make({ kind: 'buy', date: '2025-04-10', quantity: '100', rate: '500', charges: '100', stt: '50', brokerId: broker });
    expect(t).toMatchObject({ code: 'SH-00001', amount: '50000.00', broker: { name: 'Zed Broking' } });
    expect(await c.balance('Investment in Shares')).toBe('50100.00');
    expect(await c.balance('Securities Transaction Tax')).toBe('50.00');
    expect(await c.balance('Zed Broking')).toBe('-50150.00');
    await make({ kind: 'buy', date: '2025-06-01', quantity: '50', rate: '600', moneyLedgerId: bank });
    expect(await c.balance('Cash')).toBe('-30000.00');
  });

  it('needs exactly one place for the money', async () => {
    const buy = { kind: 'buy', quantity: '1', rate: '1' };
    expect((await post(buy)).body.error.fieldIssues).toHaveProperty('moneyLedgerId');
    expect((await post({ ...buy, brokerId: broker, moneyLedgerId: bank })).body.error.fieldIssues).toHaveProperty('moneyLedgerId');
    expect((await post({ ...buy, moneyLedgerId: await c.ledgerId('Sales') })).body.error.fieldIssues).toHaveProperty('moneyLedgerId');
  });

  it('sells the oldest shares first and splits the gain by how long each was held', async () => {
    // 100 of April (over 12 months) and 20 of June (under): cost 50,100 and 12,000.
    await make({ kind: 'sell', date: '2026-04-11', quantity: '120', rate: '700', charges: '240', stt: '84', brokerId: broker });
    expect(await c.balance('Long-term Gain on Shares')).toBe('-19700.00');
    expect(await c.balance('Short-term Gain on Shares')).toBe('-1960.00');
    expect(await c.balance('Investment in Shares')).toBe('18000.00');
    expect(await c.outOfBalance()).toBe('0.00');
    expect(await holding()).toMatchObject([{ quantity: '30', cost: '18000.00', averageCost: '600.00', lots: [{ date: '2025-06-01', longTermFrom: '2026-06-02' }] }]);
  });

  it('refuses to sell more than is held, or to change what an earlier sale took', async () => {
    const short = await post({ kind: 'sell', date: '2026-05-01', quantity: '31', rate: '700', moneyLedgerId: bank });
    expect(short.body.error).toMatchObject({ reason: 'SHARES_NOT_ENOUGH', params: { available: '30' } });
    expect((await post({ kind: 'buy', date: '2025-04-05', quantity: '10', rate: '1', moneyLedgerId: bank })).body.error).toMatchObject({ reason: 'SHARES_LATER_SALE', params: { code: 'SH-00003' } });
    const { data } = await c.ok(c.get('/shares/trades?kind=buy'));
    expect((await undo(data.at(-1))).body.error.reason).toBe('SHARES_LATER_SALE');
    const scrip = (await holding())[0].scrip;
    const { id, price: _p, priceDate: _d, ...fields } = scrip;
    expect((await c.put(`/shares/scrips/${id}`, { ...fields, longTermMonths: 24 })).body.error.fieldIssues).toEqual({ longTermMonths: [{ code: 'NOT_ALLOWED' }] });
  });

  it('values holdings at the last price, and a split clears an old one', async () => {
    const scrip = (await holding())[0].scrip;
    await c.ok(c.put(`/shares/scrips/${tata}/price`, { price: '650', date: '2026-05-01', version: scrip.version }));
    const all = await c.ok(c.get('/shares/holdings'));
    expect(all).toMatchObject({ data: [{ value: '19500.00', gain: '1500.00' }], totals: { cost: '18000.00', value: '19500.00', gain: '1500.00', withoutPrice: 0 } });
    const split = await make({ kind: 'split', date: '2026-05-10', splitFrom: 1, splitTo: 5 });
    expect(split.voucherId).toBeNull();
    const bonus = await make({ kind: 'bonus', date: '2026-05-12', quantity: '150' });
    expect(await holding()).toMatchObject([{ quantity: '300', cost: '18000.00', value: null, lots: [{ quantity: '150', date: '2025-06-01' }, { quantity: '150', cost: '0.00', date: '2026-05-12' }] }]);
    await c.ok(undo(bonus));
    expect((await holding())[0].quantity).toBe('150');
  });

  it('keeps a trader’s shares, day trades and dividends in accounts of their own', async () => {
    await make({ kind: 'buy', portfolio: 'trading', date: '2025-07-01', quantity: '10', rate: '100', moneyLedgerId: bank });
    const loss = await make({ kind: 'sell', portfolio: 'trading', date: '2025-07-05', quantity: '10', rate: '90', moneyLedgerId: bank });
    expect(await c.balance('Share Trading Profit and Loss')).toBe('100.00');
    await make({ kind: 'intraday', portfolio: 'trading', date: '2025-07-08', quantity: '10', rate: '100', sellRate: '97', charges: '5', stt: '1', moneyLedgerId: bank });
    expect(await c.balance('Intraday Share Profit and Loss')).toBe('35.00');
    expect((await post({ kind: 'intraday', quantity: '1', rate: '1', sellRate: '2', moneyLedgerId: bank })).body.error.fieldIssues).toHaveProperty('portfolio');
    await make({ kind: 'dividend', date: '2025-08-01', amount: '1000', tds: '100', moneyLedgerId: bank });
    expect(await c.balance('Dividend Income')).toBe('-1000.00');
    expect(await c.balance('TDS Receivable')).toBe('100.00');
    await c.ok(undo(loss));
    expect(await c.balance('Share Trading Profit and Loss')).toBe('0.00');
    expect(await c.balance('Shares Held for Trading')).toBe('1000.00');
    expect(await c.outOfBalance()).toBe('0.00');
  });

  it('takes shares held before without posting, and flags the 2018 cost rule', async () => {
    await make({ scripId: infy, kind: 'opening', date: '2016-01-01', quantity: '10', rate: '20' });
    const old = await c.ok(c.post('/shares/scrips', { name: 'Old Listed', kind: 'listed' }));
    const opening = await make({ scripId: old.id, kind: 'opening', date: '2017-06-01', quantity: '10', rate: '20' });
    expect(opening.voucherId).toBeNull();
    await make({ scripId: old.id, kind: 'sell', date: '2025-09-01', quantity: '10', rate: '120', moneyLedgerId: bank });
    const year = await c.ok(c.get('/shares/gains?fyStart=2025-04-01'));
    expect(year.rows).toMatchObject([{ scrip: { name: 'Old Listed' }, term: 'long', cost: '200.00', gain: '1000.00', grandfathered: true }]);
    expect(year.totals).toMatchObject({ long: '1000.00', short: '0.00', trading: '0.00', intraday: '-35.00', dividend: '1000.00', tds: '100.00', stt: '51.00' });
    const next = await c.ok(c.get('/shares/gains?fyStart=2026-04-01'));
    expect(next.rows).toHaveLength(2);
    expect(next.totals).toMatchObject({ long: '19700.00', short: '1960.00', stt: '84.00' });
  });
});
