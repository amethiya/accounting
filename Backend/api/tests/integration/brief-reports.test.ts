import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';
import { addDays, todayIst } from '../../src/modules/notifications/notifications.dates.js';

/** T-6701, T-6702, T-6703 and T-6705: fund flow, stock speed, interest on late payments and the GST registers. */
let h: Harness;
let c: TestCompany;
let cash: string;
const today = todayIst();
const day = (n: number) => addDays(today, n);
/** Everything sits inside the last 60 days; the fund flow reads one financial year, so it asks for the year of `day(-1)`. */
const range = `dateFrom=${day(-60)}&dateTo=${today}`;
type Row = Record<string, string>;

const party = async (name: string, partyType: string, over: object = {}) => (await c.ok(c.post('/masters/parties', { name, partyType, stateCode: '27', ...over }))).id as string;
const document = async (kind: 'sales/invoices' | 'purchase/bills', body: object) => {
  const { document: d } = await c.ok(c.post(`/${kind}`, body));
  return (await c.ok(c.post(`/${kind}/${d.id}/post`, { expectedVersion: d.version, confirmed: true }))).document as { id: string; number: string };
};
const receipt = (body: object) => c.ok(c.post('/banking/receipts', { cashBankLedgerId: cash, instrument: 'cash', post: true, confirmed: true, ...body }));

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['inventory']);
  cash = await c.ledgerId('Cash');
}, 60_000);
afterAll(() => h.close());

describe('how fast stock moves', () => {
  it('sorts items by the days their stock lasts, and names the ones that do not move', async () => {
    const [seller, buyer] = [await party('Stock seller', 'supplier'), await party('Stock buyer', 'customer')];
    const [quick, slow, still] = [await c.item('Quick bulb'), await c.item('Slow lamp'), await c.item('Still frame')];
    await document('purchase/bills', {
      date: day(-50), supplierId: seller, supplierBillNumber: 'ST-1', supplierBillDate: day(-50),
      lines: [quick, slow, still].map((itemId) => ({ itemId, quantity: '100', rate: '10' })),
    });
    await document('sales/invoices', { date: day(-10), customerId: buyer, lines: [{ itemId: quick, quantity: '90', rate: '20' }, { itemId: slow, quantity: '10', rate: '20' }] });

    const all = await c.ok(c.get(`/inventory/reports/speed?${range}`));
    const of = (name: string) => all.rows.find((r: Row) => r.itemName === name);
    expect(of('Quick bulb')).toMatchObject({ inward: '100.0000', outward: '90.0000', closing: '10.0000', speed: 'fast', lastOutOn: day(-10), daysLeft: 6 });
    expect(of('Slow lamp')).toMatchObject({ outward: '10.0000', closing: '90.0000', speed: 'slow', daysLeft: 549 });
    expect(of('Still frame')).toMatchObject({ outward: '0.0000', speed: 'not_moving', daysLeft: null, lastOutOn: null });
    expect(all.counts).toEqual({ fast: 1, normal: 0, slow: 1, not_moving: 1 });

    const only = await c.ok(c.get(`/inventory/reports/speed?${range}&speed=not_moving`));
    expect(only.rows.map((r: Row) => r.itemName)).toEqual(['Still frame']);
    expect((await c.get(`/inventory/reports/speed?${range}&fastDays=90&slowDays=30`)).status).toBe(400);
  });
});

describe('interest on late payments', () => {
  it('counts the days after the due date and the part still unpaid', async () => {
    const buyer = await party('Late buyer', 'customer');
    const [rate] = await c.sql<{ id: string }>(`SELECT id FROM tax_rates WHERE company_id = $1 AND rate = 0 AND status = 'active' LIMIT 1`, [c.id]);
    const item = await c.item('Untaxed thing', { taxRateId: rate!.id });
    const invoice = await document('sales/invoices', { date: day(-50), dueDate: day(-40), customerId: buyer, lines: [{ itemId: item, quantity: '1', rate: '36500' }] });

    const url = `/reports/late-payment-interest?${range}&side=receivable&partyId=${buyer}`;
    expect(await c.ok(c.get(url))).toMatchObject({ ratesSet: false, rows: [], totals: { bills: 0, interest: '0.00' } });

    const saved = await c.ok(c.put('/late-interest/terms', { side: 'receivable', partyId: null, annualRate: '10', freeDays: 0, version: 0 }));
    expect(saved.items).toHaveLength(1);
    expect((await c.put('/late-interest/terms', { side: 'receivable', partyId: null, annualRate: '12', freeDays: 0, version: 0 })).status).toBe(409);
    // 36,500 at 10% a year is 10 a day.
    let report = await c.ok(c.get(url));
    expect(report.rows[0]).toMatchObject({ number: invoice.number, dueDate: day(-40), days: 40, interest: '400.00', unpaid: '36500.00' });

    await receipt({ date: day(-20), counterparty: { kind: 'party', partyId: buyer }, amount: '18250', allocations: [{ targetType: 'sales_invoice', targetId: invoice.id, amount: '18250' }] });
    report = await c.ok(c.get(url));
    expect(report.rows[0].periods.map((p: { days: number; interest: string }) => [p.days, p.interest])).toEqual([[20, '200.00'], [20, '100.00']]);
    expect(report.totals).toEqual({ bills: 1, interest: '300.00' });

    // Their own rate and free days win over everyone's.
    const own = await c.ok(c.put('/late-interest/terms', { side: 'receivable', partyId: buyer, annualRate: '20', freeDays: 30, version: 0 }));
    report = await c.ok(c.get(url));
    expect(report.rows[0]).toMatchObject({ days: 10, interest: '100.00' });
    const term = own.items.find((t: { partyId: string | null }) => t.partyId === buyer);
    expect((await c.ok(c.post(`/late-interest/terms/${term.id}/remove`, { version: term.version }))).items).toHaveLength(1);
    expect((await c.put('/late-interest/terms', { side: 'payable', partyId: buyer, annualRate: '10', freeDays: 0, version: 0 })).status).toBe(400);
  });
});

describe('GST registers', () => {
  it('lists reverse charge, blocked and taken credit, and what is owed and paid', async () => {
    const seller = await party('Transporter', 'supplier', { gstin: '27AAPFU0939F1ZV' });
    const item = await c.item('Freight', { itemType: 'service', hsnCode: '996511', unit: 'NOS' });
    const bill = await document('purchase/bills', {
      date: day(-1), supplierId: seller, supplierBillNumber: 'RC-1', supplierBillDate: day(-1),
      lines: [
        { itemId: item, quantity: '1', rate: '1000', reverseCharge: true },
        { itemId: item, quantity: '1', rate: '500', itcEligibility: 'ineligible' },
        { itemId: item, quantity: '1', rate: '2000' },
      ],
    });
    const one = `dateFrom=${day(-1)}&dateTo=${day(-1)}`;
    const rcm = await c.ok(c.get(`/reports/rcm-register?${one}`));
    expect(rcm.rows).toHaveLength(1);
    expect(rcm.rows[0]).toMatchObject({ documentId: bill.id, taxable: '1000.00', cgst: '90.00', sgst: '90.00', tax: '180.00', credit: '180.00' });

    const itc = await c.ok(c.get(`/reports/itc-register?${one}`));
    expect(itc.rows[0]).toMatchObject({ taxable: '3500.00', tax: '630.00', taken: '540.00', blocked: '90.00', reversed: '0.00', reverseCharge: true });
    expect((await c.ok(c.get(`/reports/itc-register?${one}&credit=not_taken`))).rows).toHaveLength(1);

    const period = day(-1).slice(0, 7);
    const voucher = await c.ok(c.post(`/gst/gstr3b/${period}/vouchers`, { kind: 'setoff', date: day(-1) }));
    const v = await c.ok(c.get(`/accounting/vouchers/${voucher.voucherId}`));
    await c.ok(c.post(`/accounting/vouchers/${voucher.voucherId}/post`, { expectedVersion: v.version, confirmed: true }));
    const due = await c.ok(c.get(`/reports/gst-payment-register?${one}`));
    expect(due.rows).toHaveLength(1);
    expect(due.rows[0]).toMatchObject({ kind: 'due', reference: `GSTR3B-${period}` });
    expect(Number(due.closing)).toBeGreaterThanOrEqual(180);
    const paid = await c.ok(c.post(`/gst/gstr3b/${period}/vouchers`, { kind: 'payment', date: day(-1), bankLedgerId: cash, challanNumber: 'CH-1', amount: due.closing }));
    const p = await c.ok(c.get(`/accounting/vouchers/${paid.voucherId}`));
    await c.ok(c.post(`/accounting/vouchers/${paid.voucherId}/post`, { expectedVersion: p.version, confirmed: true }));
    const after = await c.ok(c.get(`/reports/gst-payment-register?${one}`));
    expect(after).toMatchObject({ closing: '0.00', totals: { due: due.closing, paid: due.closing } });
    expect(after.rows.find((r: Row) => r.kind === 'paid')).toMatchObject({ reference: 'CH-1', paid: due.closing });
  });
});

describe('fund flow', () => {
  it('explains the change in working capital to the paisa', async () => {
    const [group] = await c.sql<{ id: string }>(`SELECT id FROM ledger_groups WHERE company_id = $1 AND system_key = 'capital_account'`, [c.id]);
    const capital = (await c.ok(c.post('/masters/ledgers', { name: 'Owner capital', groupId: group!.id }))).id as string;
    await c.ok(c.post('/accounting/vouchers', { type: 'receipt', date: day(-1), post: true, lines: [{ ledgerId: cash, debit: '50000.00', credit: '0.00' }, { ledgerId: capital, debit: '0.00', credit: '50000.00' }] }));

    const flow = await c.ok(c.get(`/reports/fund-flow?dateFrom=${day(-1)}&dateTo=${today}`));
    expect(flow).toMatchObject({ difference: '0.00', balanced: true });
    expect(flow.sources.rows).toContainEqual(expect.objectContaining({ name: 'Owner capital', amount: '50000.00' }));
    expect(flow.net).toBe(flow.workingCapital.change);
    expect(flow.workingCapital.rows.map((r: Row) => r.labelKey ?? r.name)).toEqual(expect.arrayContaining(['Cash', 'stock']));
  });

  it('is closed to a role that may not see profit, and rates cannot be changed by an auditor', async () => {
    const sales = await h.as('sales-user');
    expect((await sales.get(`/reports/fund-flow?dateFrom=${day(-1)}&dateTo=${today}`)).status).toBe(403);
    const auditor = await h.as('auditor');
    expect((await auditor.get('/late-interest/terms')).status).toBe(200);
    expect((await auditor.put('/late-interest/terms', { side: 'receivable', partyId: null, annualRate: '1', freeDays: 0, version: 0 })).status).toBe(403);
  });
});
