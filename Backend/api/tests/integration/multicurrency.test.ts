import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

let h: Harness;
let c: TestCompany;
let rug: string;
let advice: string;
let bank: string;
let buyer: string;
let vendor: string;
let invoice: { id: string; documentId: string; number: string; version: number; settlements: Array<{ id: string }> };

const reason = async (r: Promise<{ body: { error: { reason: string } } }>) => (await r).body.error.reason;
const fields = async (r: Promise<{ body: { error: { fieldIssues: object } } }>) => Object.keys((await r).body.error.fieldIssues);
const make = (over: object = {}) =>
  c.post('/multicurrency/documents', { kind: 'invoice', partyId: buyer, date: '2026-04-10', currency: 'USD', rate: '83', treatment: 'lut', country: 'United States', lines: [{ itemId: rug, quantity: '10', rate: '100' }], ...over });
const pay = (id: string, over: object = {}) => c.post(`/multicurrency/documents/${id}/settlements`, { date: '2026-05-05', foreignAmount: '400', rate: '85', ledgerId: bank, bankCharges: '500', ...over });
const rate = (currency: string, onDate: string, value: string) => c.put('/multicurrency/rates', { currency, onDate, rate: value });

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['multi_currency', 'inventory']);
  rug = await c.item('Rug', { openingStock: '100', openingStockRate: '2000' });
  advice = await c.item('Design advice', { itemType: 'service', hsnCode: undefined, sacCode: '998311' });
  buyer = (await c.ok(c.post('/masters/parties', { name: 'Hudson Imports', partyType: 'customer', stateCode: '96' }))).id;
  vendor = (await c.ok(c.post('/masters/parties', { name: 'Berlin Studio', partyType: 'supplier', stateCode: '96' }))).id;
  await c.ok(c.post('/masters/bank-accounts', { name: 'City Bank', bankName: 'City Bank', accountNumber: '123456789012', ifsc: 'HDFC0001234' }));
  bank = await c.ledgerId('City Bank');
}, 60_000);
afterAll(() => h.close());

describe('rates', () => {
  it('are off until the feature is on', async () => {
    expect(await reason((await h.company([])).get('/multicurrency/rates'))).toBe('MODULE_FEATURE_DISABLED');
  });

  it('keep one value a day and answer with the latest one before a date', async () => {
    await c.ok(rate('USD', '2026-04-01', '82'));
    await c.ok(rate('USD', '2026-04-01', '82.5'));
    await c.ok(rate('USD', '2026-05-31', '84'));
    expect((await c.ok(c.get('/multicurrency/rates?currency=USD'))).total).toBe(2);
    expect(await c.ok(c.get('/multicurrency/rates/on?currency=USD&onDate=2026-04-20'))).toEqual({ rate: '82.5', onDate: '2026-04-01' });
    expect(await c.ok(c.get('/multicurrency/rates/on?currency=EUR&onDate=2026-04-20'))).toEqual({ rate: null, onDate: null });
    expect(await fields(rate('INR', '2026-04-01', '1'))).toEqual(['currency']);
  });
});

describe('an export invoice', () => {
  it('needs a customer abroad and a letter that covers the day', async () => {
    const local = (await c.ok(c.post('/masters/parties', { name: 'Pune Stores', partyType: 'customer', stateCode: '27' }))).id as string;
    expect(await reason(make({ partyId: local }))).toBe('FX_PARTY_NOT_ABROAD');
    expect(await reason(make())).toBe('FX_LUT_MISSING');
    expect(await fields(make({ treatment: 'reverse_charge' }))).toEqual(['treatment']);
    await c.ok(c.post('/multicurrency/luts', { number: 'AD270426000001A', validFrom: '2026-04-01', validTo: '2027-03-31' }));
  });

  it('is booked in rupees without GST and remembers its own currency', async () => {
    invoice = await c.ok(make());
    expect(invoice).toMatchObject({ kind: 'invoice', foreignTotal: '1000.00', foreignTax: '0.00', inrTotal: '83000.00', foreignOpen: '1000.00', state: 'open', lutNumber: 'AD270426000001A', lines: [{ item: 'Rug', quantity: '10', rate: '100', amount: '1000.00' }] });
    expect(await c.balance('Hudson Imports')).toBe('83000.00');
    expect(await c.balance('Output IGST')).toBe('0.00');
  });

  it('charges IGST when there is no letter, in both currencies', async () => {
    const d = await c.ok(make({ treatment: 'igst', date: '2026-04-12' }));
    expect(d).toMatchObject({ foreignTax: '180.00', foreignTotal: '1180.00', inrTotal: '97940.00', lutNumber: null });
    expect(await c.balance('Output IGST')).toBe('-14940.00');
    expect((await c.ok(c.post(`/multicurrency/documents/${d.id}/undo`, { reason: 'Billed twice' }))).state).toBe('undone');
    expect(await c.balance('Hudson Imports')).toBe('83000.00');
  });

  it('reaches the GST return as an export without payment, not as a nil-rated sale', async () => {
    const s = await c.ok(c.get('/gst/gstr1?period=2026-04'));
    const section = (name: string) => (s.sections as Array<{ section: string; taxable: string }>).find((x) => x.section === name)!.taxable;
    expect([section('exp'), section('nil')]).toEqual(['83000.00', '0.00']);
    const file = await c.ok(c.get('/gst/gstr1/export?period=2026-04&format=json&confirmed=true'));
    expect(file.exp).toMatchObject([{ exp_typ: 'WOPAY', inv: [{ inum: invoice.number, val: 83000, itms: [{ txval: 83000, iamt: 0 }] }] }]);
  });

  it('keeps shipping papers, and refuses a stale copy', async () => {
    const body = { country: 'United States', portCode: 'INNSA1', shippingBillNumber: '1234567', shippingBillDate: '2026-04-14', version: invoice.version };
    expect(await c.ok(c.put(`/multicurrency/documents/${invoice.id}/shipping`, body))).toMatchObject({ portCode: 'INNSA1', shippingBillNumber: '1234567' });
    expect(await reason(c.put(`/multicurrency/documents/${invoice.id}/shipping`, body))).toBe('MODULE_VERSION_CONFLICT');
    expect(await c.ok(c.get('/multicurrency/exports?from=2026-04-01&to=2026-04-30'))).toMatchObject({ taxable: '83000.00', igst: '0.00', missingShipping: 0, rows: [{ treatment: 'lut', shippingBillNumber: '1234567' }] });
  });
});

describe('a payment', () => {
  it('splits into the bank, its charges, the invoice and the exchange gain', async () => {
    invoice = await c.ok(pay(invoice.id));
    expect(invoice).toMatchObject({ state: 'part', foreignOpen: '600.00', inrOpen: '49800.00', settlements: [{ inrAmount: '34000.00', gain: '800.00', bankCharges: '500.00' }] });
    expect([await c.balance('City Bank'), await c.balance('Bank Charges'), await c.balance('Exchange Gain and Loss'), await c.balance('Hudson Imports')]).toEqual(['33500.00', '500.00', '-800.00', '49800.00']);
    expect(await c.outOfBalance()).toBe('0.00');
  });

  it('shows on the ordinary invoice, which cannot be cancelled under it', async () => {
    const [s] = await c.sql<{ n: number }>(`SELECT count(*)::int AS n FROM voucher_settlements WHERE company_id = $1 AND target_id = $2 AND released_at IS NULL`, [c.id, invoice.documentId]);
    expect(s!.n).toBe(1);
    expect(await reason(c.post(`/multicurrency/documents/${invoice.id}/undo`, { reason: 'x' }))).toBe('FX_PAID_FIRST');
  });

  it('refuses too much, a day before the invoice, a future day and an account that is not a bank', async () => {
    expect(await reason(pay(invoice.id, { foreignAmount: '600.01' }))).toBe('FX_OVER_OPEN');
    expect(await fields(pay(invoice.id, { date: '2026-04-09' }))).toEqual(['date']);
    expect(await fields(pay(invoice.id, { date: '2099-01-01' }))).toEqual(['date']);
    expect(await fields(pay(invoice.id, { ledgerId: await c.ledgerId('Bank Charges') }))).toEqual(['ledgerId']);
  });

  it('can be undone and made again', async () => {
    const back = await c.ok(c.post(`/multicurrency/documents/${invoice.id}/settlements/${invoice.settlements[0]!.id}/undo`, { reason: 'Wrong rate' }));
    expect(back).toMatchObject({ state: 'open', foreignOpen: '1000.00', settlements: [{ undone: true }] });
    expect(await c.balance('City Bank')).toBe('0.00');
    await c.ok(pay(invoice.id));
  });
});

describe('a bill from abroad', () => {
  it('books GST on services under reverse charge, and loses when the rate has risen', async () => {
    const body = { kind: 'bill', partyId: vendor, currency: 'EUR', rate: '90', treatment: 'reverse_charge', country: null, supplierBillNumber: 'BS-7', lines: [{ itemId: advice, quantity: '1', rate: '500' }] };
    expect(await fields(make({ ...body, supplierBillNumber: null }))).toEqual(['supplierBillNumber']);
    const bill = await c.ok(make(body));
    expect(bill).toMatchObject({ foreignTotal: '500.00', inrTotal: '45000.00', supplierBillNumber: 'BS-7' });
    expect(await c.balance('Berlin Studio')).toBe('-45000.00');
    expect(await c.balance('RCM IGST Payable')).toBe('-8100.00');
    expect(await c.ok(pay(bill.id, { foreignAmount: '200', rate: '92', bankCharges: '0' }))).toMatchObject({ foreignOpen: '300.00', settlements: [{ inrAmount: '18400.00', gain: '-400.00' }] });
    expect(await c.balance('Berlin Studio')).toBe('-27000.00');
  });
});

describe('value at a period end', () => {
  it('needs a rate for every currency in use', async () => {
    const now = await c.ok(c.get('/multicurrency/outstanding?asOf=2026-05-31'));
    expect(now).toMatchObject({ missingRates: ['EUR'], rows: [{ foreignOpen: '600.00', inrNow: '50400.00', gain: '600.00' }, { foreignOpen: '300.00', gain: null }] });
    expect(await reason(c.post('/multicurrency/revaluations', { asOf: '2026-05-31' }))).toBe('FX_RATE_MISSING');
    await c.ok(rate('EUR', '2026-05-31', '93'));
  });

  it('is seen as it stood on the day, before the payments', async () => {
    const then = await c.ok(c.get('/multicurrency/outstanding?asOf=2026-04-30'));
    expect(then.rows).toMatchObject([{ foreignOpen: '1000.00', rate: '82.5', gain: '-500.00' }, { foreignOpen: '500.00' }]);
  });

  it('writes the difference and turns it round the next day', async () => {
    const { data } = await c.ok(c.post('/multicurrency/revaluations', { asOf: '2026-05-31' }));
    expect(data).toMatchObject([{ asOf: '2026-05-31', gain: '-300.00', documents: 2, canUndo: true }]);
    const vouchers = await c.sql<{ day: string; net: string }>(
      `SELECT to_char(v.voucher_date, 'YYYY-MM-DD') AS day, sum(l.debit - l.credit)::numeric(18,2)::text AS net FROM voucher_lines l JOIN vouchers v ON v.id = l.voucher_id JOIN ledgers g ON g.id = l.ledger_id
        WHERE v.company_id = $1 AND g.name = 'Unrealised Exchange Gain and Loss' AND v.status = 'posted' GROUP BY 1 ORDER BY 1`,
      [c.id],
    );
    expect(vouchers).toEqual([{ day: '2026-05-31', net: '300.00' }, { day: '2026-06-01', net: '-300.00' }]);
    expect([await c.balance('Hudson Imports'), await c.outOfBalance()]).toEqual(['49800.00', '0.00']);
    expect(await reason(c.post('/multicurrency/revaluations', { asOf: '2026-05-31' }))).toBe('FX_REVALUED_LATER');
    expect(await reason(rate('EUR', '2026-05-31', '94'))).toBe('FX_RATE_IN_USE');
  });

  it('can be undone, which frees the rates', async () => {
    const [run] = (await c.ok(c.get('/multicurrency/revaluations'))).data as Array<{ id: string }>;
    expect((await c.ok(c.post(`/multicurrency/revaluations/${run!.id}/undo`, { reason: 'Wrong rate' }))).data[0]).toMatchObject({ undone: true, canUndo: false });
    expect(await c.balance('Unrealised Exchange Gain and Loss')).toBe('0.00');
    const eur = (await c.ok(c.get('/multicurrency/rates?currency=EUR'))).data[0].id as string;
    expect(await c.ok(c.post(`/multicurrency/rates/${eur}/remove`))).toEqual({ removed: true });
  });
});

describe('the reports and lists', () => {
  it('add up realised gains and losses by currency', async () => {
    const g = await c.ok(c.get('/multicurrency/gains?from=2026-04-01&to=2026-06-30'));
    expect(g).toMatchObject({ net: '400.00', byCurrency: [{ currency: 'EUR', paid: '200.00', loss: '400.00' }, { currency: 'USD', received: '400.00', gain: '800.00' }] });
    expect(g.rows).toHaveLength(2);
  });

  it('list both kinds with their open amounts, and keep a letter in use', async () => {
    const page = await c.ok(c.get('/multicurrency/documents?search=hudson'));
    expect((page.data as Array<{ state: string }>).map((d) => d.state).sort()).toEqual(['part', 'undone']);
    const [lut] = (await c.ok(c.get('/multicurrency/luts'))).data as Array<{ id: string }>;
    expect(await reason(c.post(`/multicurrency/luts/${lut!.id}/remove`))).toBe('FX_RATE_IN_USE');
  });

  it('clears the last paisa with the last payment', async () => {
    const d = await c.ok(pay(invoice.id, { foreignAmount: '600', rate: '82.123457', date: '2026-06-10', bankCharges: '0' }));
    expect(d).toMatchObject({ state: 'paid', foreignOpen: '0.00', inrOpen: '0.00' });
    expect([await c.balance('Hudson Imports'), await c.outOfBalance()]).toEqual(['0.00', '0.00']);
  });

  it('keeps one company’s rates away from another', async () => {
    const other = await h.company(['multi_currency']);
    expect((await other.ok(other.get('/multicurrency/rates'))).total).toBe(0);
    expect(await reason(other.get(`/multicurrency/documents/${invoice.id}`))).toBe('MODULE_RECORD_NOT_FOUND');
  });
});
