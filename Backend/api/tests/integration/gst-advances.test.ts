import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';
import { addDays, todayIst } from '../../src/modules/notifications/notifications.dates.js';

/** T-6704: GST on money received before the invoice, in the books and in the two returns. */
let h: Harness;
let c: TestCompany;
let cash: string;
let buyer: string;
let item: string;
let rate18: string;
const today = todayIst();
/** The advance comes last month, the invoice this month. */
const thisMonth = today.slice(0, 7);
const received = `${addDays(`${thisMonth}-01`, -1).slice(0, 7)}-10`;
const lastMonth = received.slice(0, 7);
const invoiced = `${thisMonth}-01`;

const section = async (period: string, name: string) => (await c.ok(c.get(`/gst/gstr1/${name}?period=${period}`))).rows;
const threeB = async (period: string) => c.ok(c.get(`/gst/gstr3b?period=${period}`));
const receipt = async (amount: string, date = received) => {
  const made = await c.ok(c.post('/banking/receipts', { date, cashBankLedgerId: cash, instrument: 'cash', counterparty: { kind: 'party', partyId: buyer }, amount, post: true, confirmed: true }));
  return { id: made.document.id as string, voucherId: made.document.voucher.id as string };
};
const listed = async () => (await c.ok(c.get('/gst/advances/receipts'))).items as { voucherId: string; available: string }[];
const outOfBooks = async (period: string) => (await threeB(period)).booksCheck.filter((r: { line: string; difference: string }) => r.line === 'output' && r.difference !== '0.00');

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
  cash = await c.ledgerId('Cash');
  buyer = (await c.ok(c.post('/masters/parties', { name: 'Service buyer', partyType: 'customer', stateCode: '27' }))).id;
  item = await c.item('Consulting', { itemType: 'service', hsnCode: '998311', unit: 'NOS' });
  rate18 = (await c.sql<{ id: string }>(`SELECT id FROM tax_rates WHERE company_id = $1 AND rate = 18 AND status = 'active' LIMIT 1`, [c.id]))[0]!.id;
}, 60_000);
afterAll(() => h.close());

describe('GST on advances', () => {
  let advance: { id: string; version: number; uses: { id: string }[] };
  let money: { id: string; voucherId: string };
  let invoice: { id: string; version: number };

  it('owes the tax in the month the money came in', async () => {
    money = await receipt('23600');
    expect((await listed())[0]).toMatchObject({ voucherId: money.voucherId, available: '23600.00' });
    const body = { voucherId: money.voucherId, placeOfSupply: '27', taxRateId: rate18, gross: '11800', note: null };
    expect((await c.post('/gst/advances', { ...body, gross: '23600.01' })).body.error.reason).toBe('GST_ADVANCE_TOO_LARGE');
    expect((await c.post('/gst/advances', { ...body, placeOfSupply: '96' })).status).toBe(400);
    advance = await c.ok(c.post('/gst/advances', body));
    expect(advance).toMatchObject({ status: 'open', date: received, supplyType: 'INTRA', taxable: '10000.00', cgst: '900.00', sgst: '900.00', left: '11800.00', toUse: false });
    expect((await listed())[0]!.available).toBe('11800.00');
    expect(await c.balance('GST on Advances Received')).toBe('1800.00');
    expect(await c.balance('Output CGST')).toBe('-900.00');

    expect(await section(lastMonth, 'at')).toEqual([{ placeOfSupply: '27', supplyType: 'INTRA', rate: '18', taxable: '10000.00', igst: '0.00', cgst: '900.00', sgst: '900.00', cess: '0.00' }]);
    expect((await threeB(lastMonth)).t31.a).toMatchObject({ taxable: '10000.00', cgst: '900.00', sgst: '900.00' });
    expect(await outOfBooks(lastMonth)).toEqual([]);
    const summary = await c.ok(c.get(`/gst/gstr1?period=${lastMonth}`));
    expect(summary.totals).toMatchObject({ taxable: '10000.00', cgst: '900.00' });
    expect(summary.checks).toContainEqual({ code: 'advances_not_reported', severity: 'info', count: 1 });
  });

  it('keeps the receipt as it is while the advance stands', async () => {
    const document = await c.ok(c.get(`/banking/receipts/${money.id}`));
    const refused = await c.post(`/banking/receipts/${money.id}/void`, { expectedVersion: document.version, reason: 'wrong' });
    expect(refused.body.error.reason).toBe('GST_ADVANCE_RECEIPT_LINKED');
  });

  it('takes the tax back in the month of the invoice', async () => {
    const { document } = await c.ok(c.post('/sales/invoices', { date: invoiced, customerId: buyer, lines: [{ itemId: item, quantity: '1', rate: '10000' }] }));
    invoice = (await c.ok(c.post(`/sales/invoices/${document.id}/post`, { expectedVersion: document.version, confirmed: true }))).document;
    // The receipt is matched to the invoice, so the checks ask for the advance too.
    const r = await c.ok(c.get(`/banking/receipts/${money.id}`));
    await c.ok(c.put(`/banking/receipts/${money.id}/allocations`, { expectedVersion: r.version, allocations: [{ targetType: 'sales_invoice', targetId: invoice.id, amount: '11800' }] }));
    const options = await c.ok(c.get(`/gst/advances/${advance.id}/invoices`));
    expect(options.items).toMatchObject([{ id: invoice.id, total: '11800.00', room: '11800.00' }]);

    expect((await c.post(`/gst/advances/${advance.id}/use`, { invoiceId: invoice.id, gross: '11800.01', version: advance.version })).body.error.reason).toBe('GST_ADVANCE_TOO_LARGE');
    advance = await c.ok(c.post(`/gst/advances/${advance.id}/use`, { invoiceId: invoice.id, gross: '5900', version: advance.version }));
    expect(advance).toMatchObject({ status: 'open', left: '5900.00', uses: [{ taxable: '5000.00', cgst: '450.00' }] });
    advance = await c.ok(c.post(`/gst/advances/${advance.id}/use`, { invoiceId: invoice.id, gross: '5900', version: advance.version }));
    expect(advance).toMatchObject({ status: 'used', left: '0.00' });

    expect(await section(thisMonth, 'atadj')).toMatchObject([{ placeOfSupply: '27', rate: '18', taxable: '10000.00', cgst: '900.00' }]);
    expect(await section(thisMonth, 'at')).toEqual([]);
    // The invoice's tax and the advance's cancel out.
    expect((await threeB(thisMonth)).t31.a).toMatchObject({ taxable: '0.00', cgst: '0.00', sgst: '0.00' });
    expect(await outOfBooks(thisMonth)).toEqual([]);
    expect(await c.balance('GST on Advances Received')).toBe('0.00');
    expect(await c.balance('Output CGST')).toBe('-900.00');
    expect(await c.outOfBalance()).toBe('0.00');
  });

  it('undoes a use, and only then cancels the advance', async () => {
    expect((await c.post(`/gst/advances/${advance.id}/cancel`, { version: advance.version, reason: 'mistake' })).body.error.reason).toBe('GST_ADVANCE_IN_USE');
    for (const { id } of [...advance.uses]) advance = await c.ok(c.post(`/gst/advances/${advance.id}/undo-use`, { useId: id, version: advance.version, reason: 'mistake' }));
    // Matched to the invoice but not used on it: the tax would be paid twice.
    expect(advance).toMatchObject({ status: 'open', left: '11800.00' });
    const cancelled = await c.ok(c.post(`/gst/advances/${advance.id}/cancel`, { version: advance.version, reason: 'mistake' }));
    expect(cancelled).toMatchObject({ status: 'cancelled', left: '0.00' });
    expect(await section(lastMonth, 'at')).toEqual([]);
    expect(await c.balance('Output CGST')).toBe('-900.00');
    expect((await c.ok(c.get('/gst/advances?status=open'))).items).toEqual([]);
  });

  it('reports an advance and its invoice in the same month by the invoice alone, and warns when one is forgotten', async () => {
    const r = await receipt('1180', invoiced);
    let a = await c.ok(c.post('/gst/advances', { voucherId: r.voucherId, placeOfSupply: '29', taxRateId: rate18, gross: '1180', note: null }));
    expect(a).toMatchObject({ supplyType: 'INTER', igst: '180.00' });
    const { document } = await c.ok(c.post('/sales/invoices', { date: invoiced, customerId: buyer, lines: [{ itemId: item, quantity: '1', rate: '1000' }] }));
    const posted = (await c.ok(c.post(`/sales/invoices/${document.id}/post`, { expectedVersion: document.version, confirmed: true }))).document;
    const held = await c.ok(c.get(`/banking/receipts/${r.id}`));
    await c.ok(c.put(`/banking/receipts/${r.id}/allocations`, { expectedVersion: held.version, allocations: [{ targetType: 'sales_invoice', targetId: posted.id, amount: '1180' }] }));
    const checks = async () => (await c.ok(c.get(`/gst/readiness?period=${thisMonth}`))).checks.map((x: { code: string }) => x.code);
    expect(await checks()).toContain('advance_not_used');
    a = await c.ok(c.post(`/gst/advances/${a.id}/use`, { invoiceId: posted.id, gross: '1180', version: a.version }));
    expect(await checks()).not.toContain('advance_not_used');
    expect(await section(thisMonth, 'at')).toEqual([]);
    expect(await section(thisMonth, 'atadj')).toEqual([]);
    const blocked = await c.put(`/banking/receipts/${r.id}/allocations`, { expectedVersion: held.version + 1, allocations: [] });
    if (blocked.status < 300) {
      const inv = await c.ok(c.get(`/sales/invoices/${posted.id}`));
      expect((await c.post(`/sales/invoices/${posted.id}/void`, { expectedVersion: inv.version, reason: 'wrong' })).body.error.reason).toBe('GST_ADVANCE_INVOICE_LINKED');
    }
  });

  it('is read-only to an auditor', async () => {
    const auditor = await h.as('auditor');
    expect((await auditor.get('/gst/advances')).status).toBe(200);
    expect((await auditor.post('/gst/advances', { voucherId: advance.id, placeOfSupply: '27', taxRateId: rate18, gross: '1', note: null })).status).toBe(403);
  });
});
