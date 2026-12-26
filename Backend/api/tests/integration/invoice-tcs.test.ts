import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';
import { todayIst } from '../../src/modules/notifications/notifications.dates.js';

/** T-6707: TCS charged on the sales invoice, in the total, the books and the TCS register at once. */
let h: Harness;
let c: TestCompany;
let buyer: string;
let noPan: string;
let scrap: string;
let section: { code: string; rate: string };
let bank: string;
const today = todayIst();
const year = Number(today.slice(5, 7)) >= 4 ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1;
const quarter = Math.floor(((Number(today.slice(5, 7)) + 8) % 12) / 3) + 1;
const period = `kind=tcs&taxYear=${year}&quarter=Q${quarter}`;
const body = (customerId: string, extra: object = {}) => ({ date: today, customerId, lines: [{ itemId: scrap, quantity: '100', rate: '1000' }], ...extra });
const invoice = (customerId: string, extra: object = {}) => c.ok(c.post('/sales/invoices', body(customerId, { post: true, confirmed: true, ...extra })));
const entries = async () => (await c.ok(c.get(`/tds/entries?${period}`))).items as { id: string; tax: string; base: string; state: string; sourceId: string; onInvoice: boolean }[];

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
  buyer = (await c.ok(c.post('/masters/parties', { name: 'Scrap buyer', partyType: 'customer', stateCode: '27', pan: 'AAACF1234C' }))).id;
  noPan = (await c.ok(c.post('/masters/parties', { name: 'No PAN buyer', partyType: 'customer', stateCode: '27' }))).id;
  scrap = await c.item('Scrap', { hsnCode: '7204', unit: 'KGS' });
  bank = await c.ledgerId('Cash');
}, 60_000);
afterAll(() => h.close());

describe('TCS on the invoice', () => {
  let id: string;

  it('offers the kinds of sale that carry TCS, with a higher rate when there is no PAN', async () => {
    const items = (await c.ok(c.get(`/sales/tcs-options?customerId=${buyer}&date=${today}`))).items as { code: string; rate: string; noPan: boolean; usual: boolean }[];
    expect(items.length).toBeGreaterThan(0);
    section = items.find((s) => Number(s.rate) > 0)!;
    const without = (await c.ok(c.get(`/sales/tcs-options?customerId=${noPan}&date=${today}`))).items.find((s: { code: string }) => s.code === section.code);
    expect(without.noPan).toBe(true);
    expect(Number(without.rate)).toBeGreaterThan(Number(section.rate));
    expect((await c.ok(c.get(`/sales/tcs-options?customerId=${buyer}&date=2025-12-01`))).items).toEqual([]);
    expect((await c.post('/sales/invoices', body(buyer, { tcsSectionCode: 'NOPE' }))).body.error.reason).toBe('TDS_SECTION_INVALID');
  });

  it('adds it to the total, after GST, and leaves GST alone', async () => {
    const made = (await invoice(buyer, { tcsSectionCode: section.code })).document;
    id = made.id;
    const tax = Math.round((118000 * Number(section.rate)) / 100);
    expect(made.tcs).toEqual({ sectionCode: section.code, rate: String(Number(section.rate)), base: '118000.00', amount: `${tax}.00` });
    expect(made.totals).toMatchObject({ taxableTotal: '100000.00', cgstTotal: '9000.00', sgstTotal: '9000.00', grandTotal: `${118000 + tax}.00` });
    expect(await c.balance('TCS Payable')).toBe(`-${tax}.00`);
    expect(await c.outOfBalance()).toBe('0.00');
    const register = await c.ok(c.get(`/reports/sales-register?dateFrom=${today}&dateTo=${today}`));
    expect(register.totals).toMatchObject({ tcs: `${tax}.00`, total: `${118000 + tax}.00` });
  });

  it('is already in the TCS register, so nobody is asked to record it again', async () => {
    const [entry] = await entries();
    expect(entry).toMatchObject({ sourceId: id, base: '118000.00', state: 'recorded', onInvoice: true });
    await c.ok(c.put(`/tds/parties/${buyer}`, { kind: 'tcs', sectionCode: section.code }));
    expect((await c.ok(c.get(`/tds/pending?${period}`))).items).toEqual([]);
    expect((await c.post(`/tds/entries/${entry!.id}/cancel`, { reason: 'Wrong' })).body.error.reason).toBe('TDS_ENTRY_ON_INVOICE');
  });

  it('goes with the invoice, unless it is already paid to the government', async () => {
    const cancel = async (doc: string) => {
      const { version } = await c.ok(c.get(`/sales/invoices/${doc}`));
      return c.post(`/sales/invoices/${doc}/void`, { expectedVersion: version, reason: 'Wrong' });
    };
    const other = (await invoice(noPan, { tcsSectionCode: section.code })).document.id;
    await c.ok(cancel(other));
    expect((await entries()).find((e) => e.sourceId === other)?.state).toBe('cancelled');

    const entry = (await entries()).find((e) => e.sourceId === id)!;
    await c.ok(c.post('/tds/deposits', { clientRef: crypto.randomUUID(), kind: 'tcs', depositDate: today, entryIds: [entry.id], interest: '0', fee: '0', bankLedgerId: bank, post: true }));
    expect((await cancel(id)).body.error.reason).toBe('TDS_ENTRY_IN_DEPOSIT');
    expect(await c.balance('TCS Payable')).toBe('0.00');
  });

  it('a draft can drop it again, and a copy keeps it', async () => {
    const draft = (await c.ok(c.post('/sales/invoices', body(buyer, { tcsSectionCode: section.code })))).document;
    expect(draft.voucherPreview.balanced).toBe(true);
    const without = (await c.ok(c.put(`/sales/invoices/${draft.id}`, body(buyer, { expectedVersion: draft.version })))).document;
    expect(without.tcs).toBeNull();
    expect(without.totals.grandTotal).toBe('118000.00');
    expect((await c.ok(c.post(`/sales/invoices/${id}/copy`, {}))).document.tcs.sectionCode).toBe(section.code);
  });
});
