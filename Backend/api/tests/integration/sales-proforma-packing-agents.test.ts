import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

/**
 * Proforma invoices, packing lists, the invoice designer and agents, through the API against a company of their own.
 * Needs Postgres and Redis (see helpers/live-env.ts).
 */
let h: Harness;
let c: TestCompany;
let customerId: string;
let chair: string;
let setup: string;

const DATE = '2026-06-10';
const line = (itemId: string, quantity: string, rate: string, over: object = {}) => ({ itemId, quantity, rate, ...over });
const header = (over: object = {}) => ({ date: DATE, customerId, placeOfSupply: '27', lines: [line(chair, '100', '50')], ...over });
const reason = async (reply: ReturnType<TestCompany['get']>) => (await reply).body.error?.reason as string;

/** A sales write answers with the document inside. */
const doc = async (reply: ReturnType<TestCompany['post']>) => (await c.ok(reply)).document;

async function issuedProforma(over: object = {}): Promise<string> {
  const made = await doc(c.post('/sales/proformas', header(over)));
  await c.ok(c.post(`/sales/proformas/${made.id}/issue`, { expectedVersion: made.version }));
  return made.id as string;
}
async function postedInvoice(over: object = {}): Promise<{ id: string; version: number }> {
  const made = await doc(c.post('/sales/invoices', header(over)));
  await c.ok(c.post(`/sales/invoices/${made.id}/post`, { expectedVersion: made.version, confirmed: true }));
  return c.ok(c.get(`/sales/invoices/${made.id}`));
}
const box = (lineId: string, over: object = {}) => ({ boxFrom: 1, boxTo: 1, packageType: 'carton', items: [{ lineId, quantity: '10' }], ...over });

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['quotations', 'sales_orders', 'proforma_invoices', 'sales_agents']);
  customerId = (await c.ok(c.post('/masters/parties', { partyType: 'customer', name: 'Lakeview Stores', stateCode: '27' }))).id;
  chair = await c.item('Chair');
  setup = await c.item('Setting up', { itemType: 'service', hsnCode: undefined, sacCode: '998311' });
}, 60_000);
afterAll(() => h.close());

describe('proforma invoice', () => {
  it('is closed while the feature is off', async () => {
    const off = await h.company([]);
    expect((await off.post('/sales/proformas', header())).body.error).toMatchObject({ reason: 'SALES_FEATURE_DISABLED', params: { feature: 'proforma_invoices' } });
    expect((await off.get('/sales/defaults')).body.features).toMatchObject({ proformaInvoices: false, salesAgents: false });
  });

  it('gets its own number and posts nothing', async () => {
    const id = await issuedProforma({ validUntil: '2099-01-31' });
    const doc = await c.ok(c.get(`/sales/proformas/${id}`));
    expect(doc).toMatchObject({ docType: 'proforma_invoice', status: 'issued', derivedStatus: 'open', validUntil: '2099-01-31', voucher: null, totals: { grandTotal: '5900.00' } });
    expect(doc.number).toMatch(/^PI\//);
    expect(await c.sql('SELECT 1 FROM vouchers WHERE company_id = $1', [c.id])).toHaveLength(0);
  });

  it('shows as expired once its last date has passed', async () => {
    const id = await issuedProforma({ validUntil: DATE });
    expect((await c.ok(c.get(`/sales/proformas/${id}`))).derivedStatus).toBe('expired');
  });

  it('goes from quotation to proforma to invoice, keeping the agent, and is then used up', async () => {
    const agent = await c.ok(c.post('/sales/agents', { name: 'Chain agent', commissionPercent: '3' }));
    const quote = await doc(c.post('/sales/quotations', header({ agentId: agent.id, agentCommissionPercent: '4' })));
    await c.ok(c.post(`/sales/quotations/${quote.id}/issue`, { expectedVersion: quote.version }));
    const proforma = await doc(c.post('/sales/conversions', { targetType: 'proforma_invoice', sources: [{ documentId: quote.id }] }));
    await c.ok(c.post(`/sales/proformas/${proforma.id}/issue`, { expectedVersion: 1 }));
    const invoice = await doc(c.post('/sales/conversions', { targetType: 'sales_invoice', sources: [{ documentId: proforma.id }] }));
    expect((await c.ok(c.get(`/sales/invoices/${invoice.id}`))).agent).toEqual({ id: agent.id, name: 'Chain agent', commissionPercent: '4' });
    expect((await c.ok(c.get(`/sales/proformas/${proforma.id}`))).derivedStatus).toBe('invoiced');
    expect((await c.post('/sales/conversions', { targetType: 'sales_invoice', sources: [{ documentId: proforma.id }] })).status).toBeGreaterThanOrEqual(400);
  });
});

describe('packing list', () => {
  it('is empty at first, then keeps boxes, weights and what is left to pack', async () => {
    const id = await issuedProforma({ lines: [line(chair, '100', '50'), line(setup, '1', '500')] });
    const path = `/sales/documents/${id}/packing-list`;
    const empty = await c.ok(c.get(path));
    // The service line is never packed.
    expect(empty).toMatchObject({ version: 0, boxes: [], lines: [{ itemName: 'Chair', quantity: '100', packed: '0', remaining: '100' }] });
    const chairs = empty.lines[0].lineId as string;
    const saved = await c.ok(
      c.put(path, { expectedVersion: 0, notes: 'Keep dry', boxes: [box(chairs, { boxTo: 8, lengthCm: '50', widthCm: '40', heightCm: '30', netWeightKg: '12.5', grossWeightKg: '13' })] }),
    );
    expect(saved).toMatchObject({ version: 1, notes: 'Keep dry', lines: [{ packed: '80', remaining: '20' }], totals: { boxes: 8, netWeightKg: '100.000', grossWeightKg: '104.000', volumeCbm: '0.480' } });
    expect(await reason(c.put(path, { expectedVersion: 0, boxes: [box(chairs)] }))).toBe('SALES_VERSION_CONFLICT');
  });

  it('refuses too much, a box used twice, a line of another bill and a gross weight under the net', async () => {
    const id = await issuedProforma();
    const path = `/sales/documents/${id}/packing-list`;
    const chairs = (await c.ok(c.get(path))).lines[0].lineId as string;
    const put = (boxes: object[]) => c.put(path, { expectedVersion: 0, boxes });
    expect((await put([box(chairs, { boxTo: 11 })])).body.error).toMatchObject({ reason: 'SALES_PACKING_EXCEEDS_QUANTITY', params: { lineNo: 1, quantity: '100', packed: '110' } });
    expect((await put([box(chairs, { boxTo: 3 }), box(chairs, { boxFrom: 3, boxTo: 4 })])).body.error).toMatchObject({ reason: 'SALES_PACKING_BOX_OVERLAP', params: { box: 3 } });
    expect(await reason(put([box('00000000-0000-4000-8000-000000000001')]))).toBe('SALES_PACKING_LINE_INVALID');
    expect((await put([box(chairs, { netWeightKg: '5', grossWeightKg: '4' })])).status).toBe(400);
    expect((await c.ok(c.get(path))).version).toBe(0);
  });

  it('waits for the bill to be issued, and is not offered on a quotation', async () => {
    const draft = await doc(c.post('/sales/proformas', header()));
    const path = `/sales/documents/${draft.id}/packing-list`;
    const chairs = (await c.ok(c.get(path))).lines[0].lineId as string;
    expect(await reason(c.put(path, { expectedVersion: 0, boxes: [box(chairs)] }))).toBe('SALES_PACKING_NOT_ALLOWED');
    expect(await reason(c.get(`${path}/pdf`))).toBe('SALES_PACKING_EMPTY');
    const quote = await doc(c.post('/sales/quotations', header()));
    expect(await reason(c.get(`/sales/documents/${quote.id}/packing-list`))).toBe('SALES_DOCUMENT_NOT_FOUND');
  });

  it('is not visible to another company', async () => {
    const other = await h.company(['proforma_invoices']);
    expect(await reason(other.get(`/sales/documents/${await issuedProforma()}/packing-list`))).toBe('SALES_DOCUMENT_NOT_FOUND');
  });
});

describe('agents', () => {
  it('keeps names unique and refuses a stale save', async () => {
    const agent = await c.ok(c.post('/sales/agents', { name: 'Ravi', phone: '98200 11223', commissionPercent: '2' }));
    expect(agent).toMatchObject({ status: 'active', version: 1, invoiceCount: 0, commissionPercent: '2' });
    expect((await c.post('/sales/agents', { name: 'RAVI' })).body.error).toMatchObject({ reason: 'SALES_AGENT_NAME_TAKEN' });
    expect((await c.post('/sales/agents', { name: 'Over', commissionPercent: '101' })).status).toBe(400);
    const off = await c.ok(c.put(`/sales/agents/${agent.id}`, { name: 'Ravi', commissionPercent: '2', status: 'inactive', expectedVersion: 1 }));
    expect(off).toMatchObject({ status: 'inactive', version: 2 });
    expect(await reason(c.put(`/sales/agents/${agent.id}`, { name: 'Ravi', expectedVersion: 1 }))).toBe('SALES_VERSION_CONFLICT');
    expect((await c.ok(c.get('/sales/agents?status=active'))).data.map((a: { name: string }) => a.name)).not.toContain('Ravi');
  });

  it('reports sales, returns and commission per agent, matching the bills', async () => {
    const own = await h.company(['sales_agents']);
    const party = (await own.ok(own.post('/masters/parties', { partyType: 'customer', name: 'Buyer', stateCode: '27' }))).id;
    const item = await own.item('Lamp');
    const agent = await own.ok(own.post('/sales/agents', { name: 'Meena', commissionPercent: '2.5' }));
    const bill = async (rate: string, over: object = {}) => {
      const made = await doc(own.post('/sales/invoices', { date: DATE, customerId: party, placeOfSupply: '27', lines: [line(item, '1', rate)], ...over }));
      await own.ok(own.post(`/sales/invoices/${made.id}/post`, { expectedVersion: made.version, confirmed: true }));
      return own.ok(own.get(`/sales/invoices/${made.id}`));
    };
    const first = await bill('1000.33', { agentId: agent.id });
    expect(first.agent).toEqual({ id: agent.id, name: 'Meena', commissionPercent: '2.5' });
    const second = await bill('2000');
    // Named after posting, at a rate agreed for this sale only.
    await own.ok(own.put(`/sales/invoices/${second.id}/agent`, { expectedVersion: second.version, agentId: agent.id, agentCommissionPercent: '10' }));
    await bill('400');
    const note = await doc(own.post(`/sales/invoices/${first.id}/credit-note`, { kind: 'return', reason: 'Broken' }));
    const draft = await own.ok(own.get(`/sales/credit-notes/${note.id}`));
    await own.ok(own.post(`/sales/credit-notes/${note.id}/post`, { expectedVersion: draft.version, confirmed: true }));

    const range = 'dateFrom=2026-04-01&dateTo=2027-03-31';
    const summary = await own.ok(own.get(`/reports/agent-summary?${range}`));
    expect(summary.data).toEqual([
      { agentId: agent.id, name: 'Meena', invoiceCount: 2, sales: '3000.33', returns: '1000.33', netSales: '2000.00', commission: '200.00' },
      { agentId: null, name: null, invoiceCount: 1, sales: '400.00', returns: '0.00', netSales: '400.00', commission: '0.00' },
    ]);
    expect(summary.totals).toMatchObject({ invoiceCount: 3, netSales: '2400.00', commission: '200.00' });
    const bills = await own.ok(own.get(`/reports/agent-sales?${range}&agentId=${agent.id}`));
    expect(bills.data.map((r: { commission: string }) => r.commission).sort()).toEqual(['-25.01', '200.00', '25.01']);
    expect(bills.totals).toEqual({ taxable: '2000.00', commission: '200.00' });
    expect((await own.ok(own.get('/sales/agents'))).data[0].invoiceCount).toBe(2);
  });

  it('changes only the agent of a posted invoice, and takes it off again', async () => {
    const agent = await c.ok(c.post('/sales/agents', { name: 'Late agent', commissionPercent: '1' }));
    const invoice = await postedInvoice();
    const path = `/sales/invoices/${invoice.id}/agent`;
    const named = await c.ok(c.put(path, { expectedVersion: invoice.version, agentId: agent.id }));
    expect(await reason(c.put(path, { expectedVersion: invoice.version, agentId: null }))).toBe('SALES_VERSION_CONFLICT');
    expect((await c.ok(c.get(`/sales/invoices/${invoice.id}`))).agent).toMatchObject({ name: 'Late agent', commissionPercent: '1' });
    await c.ok(c.put(path, { expectedVersion: named.document.version, agentId: null }));
    expect((await c.ok(c.get(`/sales/invoices/${invoice.id}`))).agent).toBeNull();
    await expect(c.sql('UPDATE sales_documents SET grand_total = 1 WHERE id = $1', [invoice.id])).rejects.toThrow();
  });
});

describe('invoice designer', () => {
  const design = {
    layout: 'banner',
    textSize: 'normal',
    parts: { companyContact: true, companyPan: true, customerReference: true, itemDescription: true, emptyDiscount: true, taxSummary: true, amountInWords: true, notes: true, terms: true },
  };
  const choices = { paperSize: 'a4', showLogo: false, showBankDetails: false, bankAccountId: null, showSignature: true, signatoryLabel: null, terms: 'Pay in 15 days', footer: null, watermarkPendingReview: true };

  it('starts with the classic layout, keeps a new choice, and an older client leaves it alone', async () => {
    const start = await c.ok(c.get('/settings'));
    expect(start.print.design.layout).toBe('classic');
    const saved = await c.ok(c.put('/settings/print', { ...choices, expectedVersion: start.version, design: { ...design, layout: 'boxed' } }));
    expect(saved.print.design.layout).toBe('boxed');
    const older = await c.ok(c.put('/settings/print', { ...choices, expectedVersion: saved.version }));
    expect(older.print.design.layout).toBe('boxed');
  });

  it('prints the first bank account when none is chosen', async () => {
    const own = await h.company([]);
    for (const [name, accountNumber] of [['First account', '001122334455'], ['Second account', '998877665544']]) {
      await own.ok(own.post('/masters/bank-accounts', { name, bankName: 'Test Bank', accountNumber, ifsc: 'HDFC0001234' }));
    }
    const { html } = await own.ok(own.post('/sales/print-preview', { ...choices, showBankDetails: true, design }));
    expect(html).toContain('001122334455');
    expect(html).not.toContain('998877665544');
  });

  it('previews choices that are not saved', async () => {
    const all = await c.ok(c.post('/sales/print-preview', { ...choices, design }));
    expect(all.html).toContain('layout-banner');
    expect(all.html).toContain('Pay in 15 days');
    const off = await c.ok(c.post('/sales/print-preview', { ...choices, design: { ...design, parts: { ...design.parts, terms: false } } }));
    expect(off.html).not.toContain('Pay in 15 days');
    expect((await c.post('/sales/print-preview', { ...choices, design: { ...design, layout: 'loud' } })).status).toBe(400);
  });
});
