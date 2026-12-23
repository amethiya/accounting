import type { SmallBalancesResponse, SmallBalanceWriteOff, TdsHeldEntry, TdsHeldResponse } from '@books/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type Reply, type TestCompany } from './helpers/specialist.js';

/** T-5502 (tax customers held back) and T-5503 (small balances cleared together), over HTTP in a company of their own. */
let h: Harness;
let c: TestCompany;
let item: string;
let cash: string;

const DAY = '2026-06-10';
const reasonOf = (r: Reply): string | undefined => r.body?.error?.reason;

const party = async (name: string, partyType: 'customer' | 'supplier'): Promise<string> => (await c.ok(c.post('/masters/parties', { name, partyType, stateCode: '27' }))).id;
const ledgerOf = async (partyId: string): Promise<string> => (await c.sql<{ ledger_id: string }>('SELECT ledger_id FROM parties WHERE id = $1', [partyId]))[0]!.ledger_id;

/** A posted invoice of `rate` plus 18% GST. */
async function invoice(customerId: string, rate: string, date = '2026-06-01'): Promise<string> {
  const res = await c.ok(c.post('/sales/invoices', { date, customerId, lines: [{ itemId: item, quantity: '1', rate }], post: true, confirmed: true }));
  return res.document.id;
}
let billNo = 0;
async function bill(supplierId: string, rate: string): Promise<string> {
  const res = await c.ok(c.post('/purchase/bills', { date: '2026-06-01', supplierId, supplierBillNumber: `B-${++billNo}`, lines: [{ itemId: item, quantity: '1', rate }], post: true, confirmed: true }));
  return res.document.id;
}
/** Money in from a customer (or out to a supplier), set against one document. */
async function pay(partyId: string, targetType: 'sales_invoice' | 'purchase_bill', targetId: string, amount: string): Promise<void> {
  const ledger = await ledgerOf(partyId);
  const sale = targetType === 'sales_invoice';
  const v = await c.ok(
    c.post('/accounting/vouchers', {
      type: sale ? 'receipt' : 'payment', date: '2026-06-05', post: true,
      lines: [
        { ledgerId: sale ? cash : ledger, debit: amount, credit: '0.00' },
        { ledgerId: sale ? ledger : cash, debit: '0.00', credit: amount },
      ],
    }),
  );
  const id = v.voucher?.id ?? v.id;
  const { token } = await c.ok(c.get(`/banking/on-account/vouchers/${id}`));
  await c.ok(c.put(`/banking/on-account/vouchers/${id}/settlements`, { token, allocations: [{ targetType, targetId, amount }] }));
}
const unpaid = async (partyId: string): Promise<string> => (await c.ok(c.get(`/banking/open-items?partyId=${partyId}`))).items.reduce((n: number, i: { balance: string }) => n + Number(i.balance), 0).toFixed(2);

const held = async (): Promise<TdsHeldResponse> => c.ok(c.get('/tds/held-back?taxYear=2026'));
const heldBody = (partyId: string, over: object = {}) => ({ clientRef: randomUUID(), partyId, heldOn: DAY, tax: '1000.00', post: true, ...over });
const record = async (partyId: string, over: object = {}): Promise<TdsHeldEntry> => (await c.ok(c.post('/tds/held-back', heldBody(partyId, over)))).entry;

const small = async (side = 'customers', upTo = '10'): Promise<SmallBalancesResponse> => c.ok(c.get(`/banking/small-balances?side=${side}&upTo=${upTo}`));
const clearBody = (list: SmallBalancesResponse, over: object = {}) => ({
  clientRef: randomUUID(), side: 'customers', date: DAY, post: true, confirmed: true, items: list.items.map(({ targetType, targetId, balance }) => ({ targetType, targetId, balance })), ...over,
});

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
  item = await c.item('Consulting kit');
  cash = await c.ledgerId('Cash');
}, 60_000);
afterAll(async () => {
  expect(await c.outOfBalance()).toBe('0.00');
  await h.close();
});

describe('T-5502 tax customers held back', () => {
  let customer: string;
  let bill1: string;
  let entry: TdsHeldEntry;

  it('spots an invoice paid short by a known rate of the value before GST', async () => {
    customer = await party('Big Corporate', 'customer');
    bill1 = await invoice(customer, '10000');
    await pay(customer, 'sales_invoice', bill1, '10800.00');
    // An unpaid amount that no rate explains is not suggested.
    const odd = await party('Odd Payer', 'customer');
    await pay(odd, 'sales_invoice', await invoice(odd, '10000'), '7000.00');
    expect((await held()).suggestions).toMatchObject([{ invoiceId: bill1, partyName: 'Big Corporate', unpaid: '1000.00', rate: '10.0000' }]);
  });

  it('moves the tax to TDS Receivable and the invoice shows as paid', async () => {
    expect((await c.ok(c.get(`/tds/held-back/invoices?partyId=${customer}`))).items).toMatchObject([{ id: bill1, unpaid: '1000.00' }]);
    const tooMuch = await c.post('/tds/held-back', heldBody(customer, { invoiceId: bill1, tax: '1000.01' }));
    expect(tooMuch).toMatchObject({ status: 422, body: { error: { reason: 'TDS_HELD_EXCEEDS_INVOICE' } } });
    entry = await record(customer, { invoiceId: bill1 });
    expect(entry).toMatchObject({ state: 'recorded', proof: 'waiting', unmatched: false, tax: '1000.00' });
    expect(await c.balance('TDS Receivable')).toBe('1000.00');
    expect(await unpaid(customer)).toBe('0.00');
    expect(await held()).toMatchObject({ total: '1000.00', waiting: '1000.00', confirmed: '0.00', suggestions: [] });
  });

  it('follows the proof: certificate first, then the yearly statement', async () => {
    const proof = (over: object) => c.put(`/tds/held-back/${entry.id}/proof`, { customerTan: 'MUMA12345B', certificateNumber: 'C-77', certificateDate: '2026-08-15', inTaxStatement: false, ...over });
    expect((await c.ok(proof({}))).entry).toMatchObject({ proof: 'certificate', customerTan: 'MUMA12345B' });
    expect((await c.ok(proof({ inTaxStatement: true }))).entry.proof).toBe('confirmed');
    expect(await held()).toMatchObject({ confirmed: '1000.00', certificate: '0.00', waiting: '0.00' });
    expect((await proof({ customerTan: 'WRONG' })).status).toBe(400);
    expect((await proof({ certificateNumber: null })).status).toBe(400);
  });

  it('locks the voucher and the invoice while the entry stands', async () => {
    const { rows } = { rows: await c.sql<{ version: number }>('SELECT version FROM vouchers WHERE id = $1', [entry.voucherId]) };
    const reversed = await c.post(`/accounting/vouchers/${entry.voucherId}/reverse`, { expectedVersion: rows[0]!.version, date: DAY });
    expect(['TDS_VOUCHER_LINKED', 'BANKING_VOUCHER_SETTLED']).toContain(reasonOf(reversed));
  });

  it('gives the invoice its balance back when cancelled', async () => {
    expect((await c.ok(c.post(`/tds/held-back/${entry.id}/cancel`, { reason: 'wrong customer' }))).entry.state).toBe('cancelled');
    expect(await c.balance('TDS Receivable')).toBe('0.00');
    expect(await unpaid(customer)).toBe('1000.00');
    expect(reasonOf(await c.post(`/tds/held-back/${entry.id}/cancel`, { reason: 'again' }))).toBe('TDS_ENTRY_STATE_INVALID');
    expect((await held()).suggestions).toHaveLength(1);
  });

  it('saves a draft that touches nothing, and records one form once', async () => {
    const clientRef = randomUUID();
    const draft = await record(customer, { invoiceId: bill1, post: false, clientRef });
    expect((await record(customer, { invoiceId: bill1, post: false, clientRef })).id).toBe(draft.id);
    expect(draft).toMatchObject({ state: 'draft', unmatched: false });
    expect(await unpaid(customer)).toBe('1000.00');
    // The draft already speaks for the whole amount.
    expect(reasonOf(await c.post('/tds/held-back', heldBody(customer, { invoiceId: bill1, tax: '1.00' })))).toBe('TDS_HELD_EXCEEDS_INVOICE');
    // Approved on the voucher screen: one press then sets it against the invoice.
    const [v] = await c.sql<{ version: number }>('SELECT version FROM vouchers WHERE id = $1', [draft.voucherId]);
    await c.ok(c.post(`/accounting/vouchers/${draft.voucherId}/post`, { expectedVersion: v!.version }));
    expect((await held()).entries.find((e) => e.id === draft.id)).toMatchObject({ state: 'recorded', unmatched: true });
    expect((await c.ok(c.post(`/tds/held-back/${draft.id}/match`))).entry.unmatched).toBe(false);
    expect(await unpaid(customer)).toBe('0.00');
  });

  it('refuses wrong dates and another customer’s invoice', async () => {
    const stranger = await party('Stranger', 'customer');
    expect(reasonOf(await c.post('/tds/held-back', heldBody(stranger, { heldOn: '2026-03-31' })))).toBe('TDS_DATE_INVALID');
    expect(reasonOf(await c.post('/tds/held-back', heldBody(stranger, { heldOn: '2099-01-01' })))).toBe('TDS_DATE_INVALID');
    expect(reasonOf(await c.post('/tds/held-back', heldBody(stranger, { invoiceId: bill1 })))).toBe('TDS_SOURCE_INVALID');
  });

  it('downloads the year only after confirming', async () => {
    expect(reasonOf(await c.get('/tds/held-back/export?taxYear=2026'))).toBe('TDS_EXPORT_CONFIRM_REQUIRED');
    expect((await c.get('/tds/held-back/export?taxYear=2026&confirmed=true')).status).toBe(200);
  });
});

describe('T-5503 small balances', () => {
  let asha: string;
  let ravi: string;

  it('lists only leftovers of documents that were already paid in part', async () => {
    asha = await party('Asha Stores', 'customer');
    ravi = await party('Ravi Traders', 'customer');
    await pay(asha, 'sales_invoice', await invoice(asha, '1000'), '1178.00'); // 2 left
    await pay(asha, 'sales_invoice', await invoice(asha, '2000'), '2355.50'); // 4.50 left
    await pay(ravi, 'sales_invoice', await invoice(ravi, '500'), '581.00'); // 9 left
    await pay(ravi, 'sales_invoice', await invoice(ravi, '500'), '570.00'); // 20 left: over the limit
    await invoice(ravi, '5'); // 5.90 never paid at all
    const list = await small();
    expect(list.items.map((i) => [i.partyName, i.balance])).toEqual([['Asha Stores', '2.00'], ['Asha Stores', '4.50'], ['Ravi Traders', '9.00']]);
    expect(list).toMatchObject({ total: '15.50', canPost: true, recent: [] });
    expect((await small('customers', '25')).items).toHaveLength(4);
    expect((await c.get('/banking/small-balances?side=customers&upTo=1000.01')).status).toBe(400);
  });

  let done: SmallBalanceWriteOff[];
  it('clears them in one go, one journal for each customer', async () => {
    const list = await small();
    const body = clearBody(list);
    const res = await c.ok(c.post('/banking/small-balances', body));
    done = res.writeOffs;
    expect(res).toMatchObject({ total: '15.50', documents: 3 });
    expect(done.map((w) => [w.partyName, w.amount, w.state, w.ledgerName])).toEqual([['Asha Stores', '6.50', 'done', 'Discount Allowed'], ['Ravi Traders', '9.00', 'done', 'Discount Allowed']]);
    expect(await c.balance('Discount Allowed')).toBe('15.50');
    expect(await unpaid(asha)).toBe('0.00');
    // Pressing the button twice changes nothing.
    expect((await c.ok(c.post('/banking/small-balances', body))).writeOffs.map((w: SmallBalanceWriteOff) => w.id)).toEqual(done.map((w) => w.id));
    expect(await c.balance('Discount Allowed')).toBe('15.50');
    expect(await small()).toMatchObject({ items: [], recent: [{ state: 'done' }, { state: 'done' }] });
    expect(reasonOf(await c.post('/banking/small-balances', { ...body, clientRef: randomUUID() }))).toBe('SMALL_BALANCE_CHANGED');
  });

  it('undoes one of them', async () => {
    const mine = done.find((w) => w.partyName === 'Asha Stores')!;
    expect((await c.ok(c.post(`/banking/small-balances/${mine.id}/cancel`, { reason: 'they will pay' }))).writeOff.state).toBe('cancelled');
    expect(await unpaid(asha)).toBe('6.50');
    expect(await c.balance('Discount Allowed')).toBe('9.00');
    expect(reasonOf(await c.post(`/banking/small-balances/${mine.id}/cancel`, { reason: 'again' }))).toBe('SMALL_BALANCE_STATE_INVALID');
  });

  it('refuses a balance that changed, and writes nothing at all then', async () => {
    const list = await small();
    const items = list.items.map((i, n) => ({ targetType: i.targetType, targetId: i.targetId, balance: n === 0 ? i.balance : '1.00' }));
    expect(reasonOf(await c.post('/banking/small-balances', clearBody(list, { items })))).toBe('SMALL_BALANCE_CHANGED');
    expect(await unpaid(asha)).toBe('6.50');
  });

  it('waits for approval as a draft, then is set against the invoices', async () => {
    const list = await small();
    const [draft] = (await c.ok(c.post('/banking/small-balances', clearBody(list, { post: false })))).writeOffs as SmallBalanceWriteOff[];
    expect(draft).toMatchObject({ state: 'draft' });
    expect((await small()).items).toEqual([]); // already on its way
    expect(reasonOf(await c.post(`/banking/small-balances/${draft!.id}/match`))).toBe('SMALL_BALANCE_STATE_INVALID');
    const [v] = await c.sql<{ version: number }>('SELECT version FROM vouchers WHERE id = $1', [draft!.voucherId]);
    await c.ok(c.post(`/accounting/vouchers/${draft!.voucherId}/post`, { expectedVersion: v!.version }));
    expect((await c.ok(c.post(`/banking/small-balances/${draft!.id}/match`))).writeOff.state).toBe('done');
    expect(await unpaid(asha)).toBe('0.00');
  });

  it('works the other way round for suppliers, into an account of your choice', async () => {
    const supplier = await party('Paper Mart', 'supplier');
    await pay(supplier, 'purchase_bill', await bill(supplier, '1000'), '995.00'); // 5 left
    const list = await small('suppliers');
    expect(list.items).toMatchObject([{ targetType: 'purchase_bill', partyName: 'Paper Mart', balance: '5.00' }]);
    expect(reasonOf(await c.post('/banking/small-balances', clearBody(list, { side: 'suppliers', ledgerId: cash })))).toBe('SMALL_BALANCE_LEDGER_INVALID');
    const res = await c.ok(c.post('/banking/small-balances', clearBody(list, { side: 'suppliers' })));
    expect(res.writeOffs[0]).toMatchObject({ state: 'done', ledgerName: 'Discount Received' });
    expect(await c.balance('Discount Received')).toBe('-5.00');
    expect(await unpaid(supplier)).toBe('0.00');
  });
});

describe('approval rules', () => {
  it('turns "post now" into a draft when a rule covers the amount', async () => {
    const [role] = await c.sql<{ id: string }>(`SELECT id FROM roles WHERE slug = 'business-owner' LIMIT 1`);
    await c.ok(c.post('/settings/approval-rules', { name: 'Every entry', route: 'company', documentType: 'manual_voucher', minAmount: '0.00', maxAmount: null, isActive: true, roleIds: [role!.id] }));
    const entry = await record(await party('Needs Approval', 'customer'), { tax: '50.00' });
    expect(entry.state).toBe('draft');
  });
});

describe('access', () => {
  it('lets an auditor look but not change', async () => {
    const auditor = await h.as('auditor');
    expect((await auditor.get('/tds/held-back?taxYear=2026')).status).toBe(200);
    expect((await auditor.get('/banking/small-balances?side=customers')).status).toBe(200);
    expect((await auditor.post('/tds/held-back', heldBody(randomUUID()))).status).toBe(403);
    expect((await auditor.post('/banking/small-balances', { ...clearBody({ items: [{ targetType: 'sales_invoice', targetId: randomUUID(), balance: '1.00' }] } as unknown as SmallBalancesResponse) })).status).toBe(403);
  });

  it('keeps companies apart', async () => {
    const other = await h.company([]);
    expect((await other.ok(other.get('/tds/held-back?taxYear=2026'))).entries).toEqual([]);
    expect((await other.ok(other.get('/banking/small-balances?side=customers'))).recent).toEqual([]);
    const [mine] = (await small()).recent;
    expect(reasonOf(await other.post(`/banking/small-balances/${mine!.id}/cancel`, { reason: 'not mine' }))).toBe('SMALL_BALANCE_NOT_FOUND');
  });
});
