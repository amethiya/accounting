import { gstinCheckChar } from '@books/shared';
import { randomUUID } from 'node:crypto';

import { addDays, csv, gstinOf, money, pdf, today, type Client, type Json } from './sample-client.js';
import type { SampleCompany, SampleParty } from './sample-companies.js';
import type { NewItem, SampleFacts } from './sample-feature-facts.js';

/**
 * Something real-looking in every feature of a sample company. Each step looks first whether its list is empty, so it can run on
 * companies that have been in use for a while and never adds a thing twice. A step that is refused is reported and left out,
 * because the person trying the app may have changed the company in a way that rules it out.
 */
const FEATURES = [
  'quotations', 'proforma_invoices', 'sales_orders', 'delivery_challans', 'recurring_invoices', 'sales_agents', 'purchase_orders', 'recurring_expenses',
  'inventory', 'multi_godown', 'stock_batches', 'second_units', 'free_quantity', 'barcodes', 'packing_material', 'fixed_assets', 'loans', 'crm', 'payroll',
  'projects', 'procurement', 'manufacturing', 'job_work', 'pos', 'multi_currency', 'share_accounts', 'trading_accounts', 'ticker',
];

/** The rows of a list, whatever the list is called in the answer. */
export function rowsOf(answer: Json): Json[] {
  if (Array.isArray(answer)) return answer;
  return answer.data ?? answer.items ?? Object.values(answer as object).find((value): value is Json[] => Array.isArray(value)) ?? [];
}

/** Runs the steps one after another and remembers which were left out. */
export class Steps {
  added = 0;
  readonly refused: string[] = [];

  async run(title: string, isThere: () => Promise<boolean>, work: () => Promise<unknown>): Promise<void> {
    try {
      if (await isThere()) return;
      await work();
      this.added += 1;
    } catch (error) {
      this.refused.push(`${title}: ${error instanceof Error ? error.message.slice(0, 700) : String(error)}`);
    }
  }
}

export async function addFeatureData(client: Client, companyId: string, spec: SampleCompany, facts: SampleFacts, steps: Steps, password: string): Promise<void> {
  const get = (path: string) => client.send(companyId, 'GET', path);
  const post = (path: string, body: object = {}) => client.send(companyId, 'POST', path, body);
  const put = (path: string, body: object) => client.send(companyId, 'PUT', path, body);
  const patch = (path: string, body: object) => client.send(companyId, 'PATCH', path, body);
  const now = today();
  const { booksStartDate: start }: { booksStartDate: string } = await get('/accounting/settings');
  /** So many days ago, but never before the books begin. */
  const ago = (days: number): string => [addDays(now, -days), start].sort()[1]!;
  /** The month so many months back, as 2026-04. */
  const monthBack = (back: number): string => {
    const [year, month] = now.split('-').map(Number) as [number, number];
    return new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 7);
  };
  const lastDayOf = (month: string): string => addDays(`${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)).toISOString().slice(0, 7)}-01`, -1);
  const fyStart = Number(now.slice(5, 7)) >= 4 ? Number(now.slice(0, 4)) : Number(now.slice(0, 4)) - 1;
  const has = (path: string) => async () => rowsOf(await get(path)).length > 0;
  
  // ---- what the company already has
  const { version, features } = await get('/settings');
  const wanted = [...FEATURES, ...(facts.yard ? ['market_yard'] : [])];
  const off = wanted.filter((key) => !(features as Json[]).some((f) => f.key === key && f.enabled));
  if (off.length > 0) await put('/settings/features', { expectedVersion: version, features: off.map((key) => ({ key, enabled: true })) });

  const all = async (path: string): Promise<Json[]> => {
    const rows: Json[] = [];
    for (let page = 1; ; page += 1) {
      const answer = await get(`${path}${path.includes('?') ? '&' : '?'}page=${page}&pageSize=100`);
      rows.push(...rowsOf(answer));
      if (page >= (answer.totalPages ?? 1)) return rows;
    }
  };
  const [rates, groups, categories, ledgers, parties, items, banks, godowns] = await Promise.all([
    all('/masters/tax-rates'), all('/masters/ledger-groups'), all('/masters/expense-categories'), all('/masters/ledgers'), all('/masters/parties'), all('/masters/items'), all('/masters/bank-accounts'),
    get('/inventory/godowns').then(rowsOf),
  ]);
  const must = <T>(value: T | undefined, what: string): T => {
    if (value === undefined) throw new Error(`${what} is missing`);
    return value;
  };
  const rateId = (rate: number): string => must(rates.find((r) => Number(r.rate) === rate), `GST ${rate}%`).id;
  const categoryId = (name: string): string => must(categories.find((c) => c.name === name), name).id;
  const cash: string = must(ledgers.find((l) => l.name === 'Cash'), 'Cash').id;
  const bankAccount: Json = must(banks.find((b) => b.name === spec.bank.name), spec.bank.name);
  const bank: string = bankAccount.ledgerId;
  const mainGodown: string = must(godowns.find((g) => g.isDefault), 'The main godown').id;

  const ledger = async (name: string, group: string): Promise<string> => {
    const known = ledgers.find((l) => l.name === name) ?? (await all(`/masters/ledgers?search=${encodeURIComponent(name)}`)).find((l) => l.name === name);
    if (known) return known.id;
    const made = await post('/masters/ledgers', { name, groupId: must(groups.find((g) => g.name === group), group).id });
    ledgers.push(made);
    return made.id;
  };
  const party = async (p: SampleParty, partyType: string, more: object = {}): Promise<string> => {
    const known = parties.find((k) => k.name === p.name);
    if (known) return known.id;
    const made = await post('/masters/parties', {
      name: p.name, partyType, stateCode: p.state, city: p.city, pincode: p.pincode, creditDays: p.creditDays,
      ...(p.pan ? { pan: p.pan, gstin: gstinOf(p.state, p.pan) } : {}), ...more,
    });
    parties.push(made);
    return made.id;
  };
  const partyId = (name: string): string => must(parties.find((p) => p.name === name), name).id;
  /** An item by its code, or a new one. */
  const item = async (wantedItem: NewItem | string, more: object = {}): Promise<Json> => {
    const code = typeof wantedItem === 'string' ? wantedItem : wantedItem.code;
    const known = items.find((i) => i.code === code);
    if (known) return known;
    if (typeof wantedItem === 'string') throw new Error(`Item ${code} is missing`);
    const made = await post('/masters/items', {
      name: wantedItem.name, code, itemType: 'goods', unit: wantedItem.unit, hsnCode: wantedItem.hsn, taxRateId: rateId(wantedItem.gst),
      ...(wantedItem.buy ? { purchaseRate: money(wantedItem.buy) } : {}), ...(wantedItem.sell ? { saleRate: money(wantedItem.sell) } : {}), ...more,
    });
    items.push(made);
    return made;
  };
  const service = async (): Promise<Json> => {
    const known = items.find((i) => i.name === facts.service.name);
    if (known) return known;
    const made = await post('/masters/items', { name: facts.service.name, itemType: 'service', unit: 'HRS', hsnCode: facts.service.sac, taxRateId: rateId(18), saleRate: money(facts.service.rate) });
    items.push(made);
    return made;
  };
  const line = (i: Json, quantity: number, rate = Number(i.saleRate)) => ({ itemId: i.id, quantity: String(quantity), rate: money(rate), taxRateId: i.taxRateId });
  const posted = async (path: string, body: object): Promise<Json> => (await post(path, { ...body, post: true, confirmed: true })).document;
  const [regular, late, outside, fourth] = spec.customers.map((c) => partyId(c.name)) as [string, string, string, string];
  const [supplierA, supplierB, supplierC] = spec.suppliers.map((s) => partyId(s.name)) as [string, string, string];
  const first = await item(spec.items[0]!.code);
  const second = await item(spec.items[1]!.code);
  const third = await item(spec.items[2]!.code);
  const invoice = (customerId: string, date: string, lines: object[], more: object = {}): Promise<Json> => posted('/sales/invoices', { customerId, date, dueDate: addDays(date, 30), lines, ...more });
  const billNo = (n: number): string => `S/${2100 + n}`;
  /** Bought from a supplier, so that there is stock to work with. */
  const bill = (supplierId: string, date: string, n: number, lines: object[], more: object = {}): Promise<Json> =>
    posted('/purchase/bills', { supplierId, date, supplierBillNumber: billNo(n), supplierBillDate: date, lines, ...more });
  const pay = (body: object): Promise<Json> => posted('/banking/payments', { cashBankLedgerId: bank, instrument: 'bank_transfer', ...body });
  const receive = (body: object): Promise<Json> => posted('/banking/receipts', { cashBankLedgerId: bank, instrument: 'bank_transfer', ...body });
  const journal = (date: string, narration: string, lines: object[]): Promise<Json> => post('/accounting/vouchers', { type: 'journal', date, narration, lines, post: true });
  const step = (title: string, isThere: () => Promise<boolean>, work: () => Promise<unknown>) => steps.run(`${spec.name}, ${title}`, isThere, work);

  // ---- more goods, so that the steps below never sell what is not there
  await step('goods for the season', async () => rowsOf(await get(`/purchase/bills?pageSize=10&search=${encodeURIComponent(billNo(0))}`)).length > 0, async () => {
    for (const [n, supplier] of [supplierA, supplierB, supplierC].entries()) {
      const wantedItems = spec.items.filter((i) => i.supplier === n);
      const lines = [];
      for (const i of wantedItems) lines.push(line(await item(i.code), Math.ceil(i.monthly * 0.6), i.buy));
      if (lines.length > 0) await bill(supplier, ago(29), n, lines);
    }
  });

  // ---- items
  await step('item groups', has('/masters/item-groups'), async () => {
    const category = await post('/masters/item-groups', { kind: 'category', name: facts.category });
    for (const [n, group] of facts.groups.entries()) {
      const made = await post('/masters/item-groups', { kind: 'group', name: group.name });
      for (const code of group.codes) await patch(`/masters/items/${(await item(code)).id}`, { groupId: made.id, ...(n < 2 ? { categoryId: category.id } : {}) });
    }
  });
  await step('GST codes', has('/masters/hsn-codes'), async () => {
    for (const i of new Map(spec.items.map((s) => [s.hsn, s])).values()) await post('/masters/hsn-codes', { code: i.hsn, kind: 'hsn', description: i.name.replace(/[ ,(]*\d.*$/, ''), defaultTaxRateId: rateId(i.gst) });
    await post('/masters/hsn-codes', { code: facts.service.sac, kind: 'sac', description: facts.service.name, defaultTaxRateId: rateId(18) });
  });
  await step('barcodes', () => Promise.resolve(Boolean(items.find((i) => i.code === facts.barcode.code)?.barcode)), async () => {
    await patch(`/masters/items/${(await item(facts.barcode.code)).id}`, { barcode: facts.barcode.number });
    await post('/inventory/barcodes/numbers', { itemIds: [second.id, third.id] });
  });
  await step('second unit', () => Promise.resolve(items.some((i) => i.altUnit)), async () => {
    await patch(`/masters/items/${second.id}`, { altUnit: 'BOX', altUnitFactor: '12' });
  });
  await step('batches', has('/inventory/lots'), async () => {
    const made = await item(facts.batch.item, { tracking: 'batch', tracksExpiry: true });
    for (const [n, lot] of facts.batch.lots.entries()) {
      await bill(supplierA, ago(55 - n * 30), 10 + n, [{ ...line(made, lot.quantity, facts.batch.item.buy), lots: [{ code: lot.code, expiryOn: addDays(now, lot.expiresIn ?? 365), quantity: String(lot.quantity) }] }]);
    }
    await invoice(fourth, ago(12), [{ ...line(made, 3), lots: [{ code: facts.batch.lots[0]!.code, quantity: '3' }] }]);
  });
  await step('packing material', has('/inventory/packing'), async () => {
    const box = await item(facts.packing.item);
    await bill(supplierC, ago(40), 20, [line(box, 60, facts.packing.item.buy)]);
    await put(`/inventory/packing/items/${(await item(facts.packing.forCode)).id}`, { materials: [{ materialItemId: box.id, quantity: '1', perQuantity: facts.packing.perQuantity, roundUp: true }] });
    await invoice(regular, ago(9), [line(await item(facts.packing.forCode), Number(facts.packing.perQuantity) * 2)]);
  });
  await step('stock count', has('/inventory/counts'), async () => {
    const count = await post('/inventory/counts', { date: now, godownId: mainGodown, fill: 'in_stock', note: 'Half-yearly count of the main store' });
    const open = await get(`/inventory/counts/${count.id}`);
    await patch(`/inventory/counts/${count.id}/lines`, { version: open.version, lines: (open.lines as Json[]).slice(0, 4).map((l, n) => ({ id: l.id, counted: String(Number(l.book) - (n === 1 ? 1 : 0)), ...(n === 1 ? { note: 'One piece short' } : {}) })) });
  });
  await step('stock below the reorder level', async () => rowsOf(await get('/inventory/reports/low-stock')).length > 0, async () => {
    const stock = rowsOf(await get('/inventory/stock?pageSize=100')).find((s) => s.itemId === third.id);
    await patch(`/masters/items/${third.id}`, { reorderLevel: String(Math.ceil(Number(stock.quantity) + 5)) });
  });

  // ---- sales
  await step('sales agents', has('/sales/agents'), async () => {
    for (const [n, a] of facts.agents.entries()) {
      const agent = await post('/sales/agents', { name: a.name, phone: `000000011${n}`, commissionPercent: a.percent, notes: n === 0 ? 'Visits customers in the city' : 'Looks after customers outside the city' });
      for (const [k, days] of [[0, 26], [1, 8]] as const) await invoice([regular, outside, fourth][(n + k) % 3]!, ago(days + n), [line([first, second][k]!, k === 0 ? 4 : 3)], { agentId: agent.id, agentCommissionPercent: a.percent });
    }
  });
  await step('proforma invoice', has('/sales/proformas'), () => post('/sales/proformas', { date: ago(6), customerId: outside, validUntil: addDays(now, 14), notes: 'Goods are sent after the advance is received.', lines: [line(second, 10), line(third, 4)], issue: true }));
  await step('delivery challan', has('/sales/challans'), async () => {
    await post('/sales/challans', { date: ago(5), customerId: regular, notes: 'Goods sent for approval', lines: [line(first, 6)], issue: true });
    const made = await post('/sales/challans', { date: ago(15), customerId: fourth, lines: [line(third, 2)], issue: true });
    await post('/sales/conversions', { targetType: 'sales_invoice', sources: [{ documentId: (made.document ?? made).id }] });
  });
  await step('recurring invoice', has('/sales/recurring'), async () => {
    const work = await service();
    await post('/sales/recurring', { name: `Monthly service, ${spec.customers[0]!.name}`, template: { customerId: regular, dueDays: 15, notes: 'Monthly visit as agreed', lines: [line(work, 4)] }, schedule: { unit: 'month', every: 1, dayOfMonth: 5, startDate: addDays(now, 5) } });
    await post('/sales/recurring', { name: `Weekly supply, ${spec.customers[3]!.name}`, template: { customerId: fourth, dueDays: 7, lines: [line(first, 5)] }, schedule: { unit: 'week', every: 1, startDate: addDays(now, 6), maxOccurrences: 12 } });
  });
  await step('accepted quotation', async () => rowsOf(await get('/sales/quotations?pageSize=50')).some((q) => q.derivedStatus === 'accepted' || q.outcome === 'accepted'), async () => {
    const made = (await post('/sales/quotations', { date: ago(20), customerId: regular, validUntil: addDays(now, 5), lines: [line(third, 6)], issue: true })).document;
    await post(`/sales/quotations/${made.id}/outcome`, { outcome: 'accepted', expectedVersion: made.version });
  });
  await step('packing list', async () => rowsOf(await get('/sales/invoices?status=posted&pageSize=20&search=PKG-101')).length > 0, async () => {
    const made = await invoice(outside, ago(4), [line(first, 24), line(second, 12)], { customerReference: 'PKG-101' });
    await put(`/sales/documents/${made.id}/packing-list`, {
      expectedVersion: 0, notes: 'Handle with care',
      boxes: [
        { boxFrom: 1, boxTo: 2, packageType: 'carton', lengthCm: '60', widthCm: '45', heightCm: '40', netWeightKg: '18', grossWeightKg: '20', marks: spec.customers[2]!.city, items: [{ lineId: made.lines[0].id, quantity: '12' }] },
        { boxFrom: 3, boxTo: 3, packageType: 'carton', lengthCm: '60', widthCm: '45', heightCm: '40', netWeightKg: '14', grossWeightKg: '16', marks: spec.customers[2]!.city, items: [{ lineId: made.lines[1].id, quantity: '12' }] },
      ],
    });
  });

  // ---- purchases and expenses
  await step('small suppliers', async () => rowsOf(await get('/small-suppliers/bills')).length > 0, async () => {
    const id = await party(facts.small, 'supplier', { udyamNumber: facts.small.udyam });
    const goods = await item(facts.packing.item);
    await put(`/small-suppliers/suppliers/${id}`, { size: 'micro', udyamNumber: facts.small.udyam, agreedDays: 45, checkedOn: ago(60), version: 0 });
    await bill(id, ago(70), 30, [line(goods, 100, facts.packing.item.buy)]);
    await bill(id, ago(20), 31, [line(goods, 80, facts.packing.item.buy)]);
  });
  await step('expenses still to pay', async () => rowsOf(await get('/expenses?pageSize=50&paymentMode=payable')).length > 0, async () => {
    const id = await party(facts.contractor, 'supplier');
    await posted('/expenses', { date: ago(18), paymentMode: 'payable', partyId: id, vendorBillNumber: 'LC/118', vendorBillDate: ago(18), dueDate: addDays(now, 10), lines: [{ categoryId: categoryId('Repairs & Maintenance'), description: facts.contractor.work, amount: money(facts.contractor.amount), taxRateId: rateId(18) }], pricesIncludeTax: false });
  });
  await step('reverse charge', async () => rowsOf(await get(`/reports/rcm-register?dateFrom=${start}&dateTo=${now}`)).length > 0, async () => {
    for (const [n, fee] of [12_000, 8_500].entries()) {
      await posted('/expenses', { date: ago(37 - n * 23), paymentMode: 'paid', paidFromLedgerId: bank, vendorName: 'Advocate for the shop lease', vendorStateCode: spec.state, pricesIncludeTax: false, lines: [{ categoryId: categoryId('Professional & Legal Fees'), description: 'Legal advice, GST paid by us', amount: money(fee), taxRateId: rateId(18), reverseCharge: true }] });
    }
  });
  await step('recurring expense', has('/expenses/recurring'), async () => {
    await post('/expenses/recurring', { name: 'Shop rent', template: { paymentMode: 'paid', paidFromLedgerId: bank, vendorName: 'Building owner', lines: [{ categoryId: categoryId('Rent'), amount: money(spec.rent) }] }, schedule: { unit: 'month', every: 1, dayOfMonth: 5, startDate: addDays(now, 7) } });
    await post('/expenses/recurring', { name: 'Internet connection', template: { paymentMode: 'paid', paidFromLedgerId: bank, vendorName: 'Internet provider', lines: [{ categoryId: categoryId('Telephone & Internet'), amount: '1499.00', taxRateId: rateId(18) }] }, schedule: { unit: 'month', every: 1, dayOfMonth: 9, startDate: addDays(now, 10) } });
  });
  await step('expense receipts', has('/expenses/receipts'), async () => {
    await client.upload(companyId, '/expenses/receipts', [{ name: 'courier-receipt.pdf', type: 'application/pdf', data: pdf(['City Courier Service', `Date: ${now}`, 'Parcel charges', 'Total: Rs 640.00', 'Paid in cash']) }]);
    await client.upload(companyId, '/expenses/receipts', [{ name: 'stationery-bill.pdf', type: 'application/pdf', data: pdf(['Modern Stationery Mart', `Bill no. 2217   Date: ${ago(3)}`, 'Paper rims and registers', 'Total: Rs 1,180.00']) }]);
  });
  await step('cost centres', has('/masters/cost-centres'), async () => {
    const centres = [await post('/masters/cost-centres', { name: 'Main shop', code: 'MAIN' }), await post('/masters/cost-centres', { name: spec.secondGodown, code: 'SECOND' })];
    for (const [n, centre] of centres.entries()) await posted('/expenses', { date: ago(14 - n), paymentMode: 'paid', paidFromLedgerId: bank, vendorName: 'Cleaning and security agency', costCentreId: centre.id, lines: [{ categoryId: categoryId('Repairs & Maintenance'), amount: money(3_200 + n * 900) }] });
  });

  // ---- bank and cash
  await step('cheques', has('/banking/cheques'), async () => {
    const number = (n: number): string => String(100_421 + n);
    const sold = await invoice(late, ago(16), [line(first, 8), line(second, 4)]);
    await receive({ date: ago(3), counterparty: { kind: 'party', partyId: late }, amount: sold.grandTotal, instrument: 'cheque', cheque: { number: number(0), date: ago(3), bank: 'Axis Bank' }, allocations: [{ targetType: 'sales_invoice', targetId: sold.id, amount: sold.grandTotal }] });
    const given = await pay({ date: ago(12), counterparty: { kind: 'party', partyId: supplierB }, amount: '25000.00', instrument: 'cheque', cheque: { number: number(1), date: ago(12) } });
    await post(`/banking/cheques/${given.id}/presented`, { expectedVersion: given.version, presentedOn: ago(9) });
    const other = await invoice(fourth, ago(24), [line(second, 5)]);
    const bad = await receive({ date: ago(14), counterparty: { kind: 'party', partyId: fourth }, amount: other.grandTotal, instrument: 'cheque', cheque: { number: number(2), date: ago(14), bank: 'Canara Bank' }, allocations: [{ targetType: 'sales_invoice', targetId: other.id, amount: other.grandTotal }] });
    await post(`/banking/cheques/${bad.id}/bounce`, { expectedVersion: bad.version, bouncedOn: ago(11), reason: 'Not enough balance in the account', charges: { amount: '295.00', ledgerId: await ledger('Bank Charges', 'Indirect Expenses') }, confirmed: true });
  });
  await step('money on account', has('/banking/on-account'), async () => {
    await receive({ date: ago(10), counterparty: { kind: 'party', partyId: outside }, amount: '15000.00', instrument: 'upi', instrumentReference: '000000451207', narration: 'Advance for the next order' });
    await pay({ date: ago(8), counterparty: { kind: 'party', partyId: supplierA }, amount: '20000.00', narration: 'Advance to the supplier' });
  });
  await step('small balances', async () => rowsOf(await get('/banking/small-balances?side=customers')).length > 0, async () => {
    for (const [n, customer] of [regular, fourth].entries()) {
      const sold = await invoice(customer, ago(22 - n), [line(second, 3 + n)]);
      const paid = money(Number(sold.grandTotal) - 1.5 + n);
      await receive({ date: ago(7), counterparty: { kind: 'party', partyId: customer }, amount: paid, allocations: [{ targetType: 'sales_invoice', targetId: sold.id, amount: paid }] });
      if (n === 0) await post('/banking/small-balances', { clientRef: randomUUID(), side: 'customers', date: ago(2), items: [{ targetType: 'sales_invoice', targetId: sold.id, balance: '1.50' }], post: true, confirmed: true });
    }
  });
  await step('receipts entered on the invoice', has('/banking/invoice-receipts'), async () => {
    const sold = await invoice(fourth, ago(3), [line(first, 5)]);
    await post('/banking/invoice-receipts', { date: ago(1), cashBankLedgerId: bank, counterparty: { kind: 'party', partyId: fourth }, amount: sold.grandTotal, instrument: 'upi', instrumentReference: '000000778120', allocations: [{ targetType: 'sales_invoice', targetId: sold.id, amount: sold.grandTotal }] });
  });
  await step('cash plan', has('/cash-plan/items'), async () => {
    const settings = await get('/cash-plan/settings').catch(() => ({ version: 0 }));
    await put('/cash-plan/settings', { minBalance: '100000.00', customerDelayDays: 7, warn: true, version: settings.version ?? 0 });
    await post('/cash-plan/items', { name: 'Salaries', direction: 'out', amount: money(spec.salaries), repeat: 'month', startsOn: addDays(now, 3) });
    await post('/cash-plan/items', { name: 'GST payment', direction: 'out', amount: '28000.00', repeat: 'month', startsOn: addDays(now, 21) });
    await post('/cash-plan/items', { name: 'Yearly insurance', direction: 'out', amount: '36000.00', repeat: 'once', startsOn: addDays(now, 40) });
  });
  await step('interest on late payment', has('/late-interest/terms'), async () => {
    await put('/late-interest/terms', { side: 'receivable', annualRate: '18', freeDays: 7, version: 0 });
    await put('/late-interest/terms', { side: 'receivable', partyId: late, annualRate: '12', freeDays: 15, version: 0 });
  });
  await step('bank statement', has('/statement/uploads'), async () => {
    const month = monthBack(1);
    const book = await get(`/reports/bank-book?dateFrom=${month}-01&dateTo=${lastDayOf(month)}&ledgerId=${bank}&pageSize=200`);
    const entries = rowsOf(book);
    let balance = Number(entries[0].balance.amount) - Number(entries[0].receipt) + Number(entries[0].payment);
    const shown = (date: string): string => date.split('-').reverse().join('/');
    const lines: Array<[string, string, number, number]> = entries.map((e) => [e.date, (e.counterLedgers[0]?.name ?? e.narration ?? 'TRANSFER').toUpperCase(), Number(e.payment), Number(e.receipt)]);
    lines.push([lastDayOf(month), 'SMS AND ACCOUNT CHARGES', 118, 0], [`${month}-15`, 'UPI RAMNATH STORES 000000612345', 0, 4_250], [`${month}-21`, 'ATM CASH WITHDRAWAL', 5_000, 0]);
    lines.sort((a, b) => a[0].localeCompare(b[0]));
    const table = lines.map(([date, text, out, inside]) => {
      balance += inside - out;
      return [shown(date), `${out ? 'NEFT DR' : 'NEFT CR'} ${text}`, out ? money(out) : '', inside ? money(inside) : '', money(balance)];
    });
    const made = await client.upload(companyId, '/statement/uploads', [{ name: `bank-statement-${month}.csv`, type: 'text/csv', data: csv([['Date', 'Description', 'Debit', 'Credit', 'Balance'], ...table]) }], { bankAccountId: bankAccount.id });
    const id = (made.upload ?? made).id;
    await waitFor(async () => !['queued', 'pending', 'processing', 'parsing'].includes((await get(`/statement/uploads/${id}`)).status));
    await post('/statement/rules', { matchText: 'ACCOUNT CHARGES', direction: 'debit', target: { kind: 'ledger', id: await ledger('Bank Charges', 'Indirect Expenses') }, applyNow: true });
    const asOf = lastDayOf(month);
    const preview = await post(`/banking/reconciliation/${bankAccount.id}/auto-match/preview`, { asOf });
    await post(`/banking/reconciliation/${bankAccount.id}/auto-match`, { asOf, confirmed: true, expected: { count: preview.proposals.length, token: preview.token } });
    // The charge that the rule recognised goes into the books.
    const selection = { mode: 'filter', filter: { uploadId: id, assignment: 'assigned', posting: 'unposted' }, expectedCount: 1 };
    const { eligible } = await post('/statement/txns/post/preview', { selection });
    await post('/statement/txns/post', { selection, confirmed: true, expected: { count: eligible.count, totalDebit: eligible.totalDebit, totalCredit: eligible.totalCredit, selectionToken: eligible.selectionToken } });
  });

  // ---- accounts
  await step('memos', has('/accounting/memos'), async () => {
    const rent = await ledger('Rent Payable', 'Current Liabilities');
    await post('/accounting/memos', { type: 'journal', date: now, narration: 'Rent for next month, to be entered when the owner sends the bill', remindOn: addDays(now, 5), lines: [{ ledgerId: must(ledgers.find((l) => l.name === 'Rent'), 'Rent').id, debit: money(spec.rent) }, { ledgerId: rent, credit: money(spec.rent) }] });
  });
  await step('journal entries', async () => rowsOf(await get('/accounting/vouchers?type=journal&pageSize=50')).length > 2, async () => {
    const salaries = must(ledgers.find((l) => l.name === 'Salaries & Wages'), 'Salaries & Wages').id;
    const bonus = await ledger('Bonus Payable', 'Current Liabilities');
    await journal(ago(35), 'Festival bonus set aside for the staff', [{ ledgerId: salaries, debit: money(spec.salaries / 4) }, { ledgerId: bonus, credit: money(spec.salaries / 4) }]);
    await journal(ago(28), 'Interest on fixed deposit for the quarter', [{ ledgerId: await ledger('Interest Receivable', 'Current Assets'), debit: '3750.00' }, { ledgerId: await ledger('Interest Received', 'Indirect Income'), credit: '3750.00' }]);
  });
  await step('budget', has('/budgets'), async () => {
    const find = (name: string): string => must(ledgers.find((l) => l.name === name), name).id;
    const each = (amount: number): string[] => Array.from({ length: 12 }, () => money(amount));
    const lines = [{ ledgerId: find('Rent'), amounts: each(spec.rent) }, { ledgerId: find('Salaries & Wages'), amounts: each(spec.salaries * 1.05) }];
    for (const [name, amount] of [['Electricity & Water', spec.electricity], ['Telephone & Internet', 1_500], ['Freight & Transport (Outward)', 5_500]] as const) {
      const known = ledgers.find((l) => l.name === name);
      if (known) lines.push({ ledgerId: known.id, amounts: each(amount) });
    }
    await post('/budgets', { name: `Running costs ${fyStart}-${String(fyStart + 1).slice(2)}`, yearStart: `${fyStart}-04-01`, costCentreId: null, lines });
  });
  await step('fixed assets', has('/fixed-assets/assets'), async () => {
    const made = new Map<string, Json>();
    for (const a of facts.assets) {
      if (!made.has(a.category)) made.set(a.category, await post('/fixed-assets/categories', { name: a.category, method: 'slm', lifeYears: a.life, residualPercent: '5', taxRate: a.tax }));
    }
    // A loan pays for most of it and the owners bring in the rest.
    const own = facts.assets.reduce((sum, a) => sum + a.cost, 0) - facts.loan.principal + 250_000;
    await receive({ date: `${monthBack(7)}-04`, counterparty: { kind: 'ledger', ledgerId: must(ledgers.find((l) => l.name === "Owner's Capital"), "Owner's Capital").id }, amount: money(own), narration: 'Own share for the new equipment' });
    const received = await post('/loans', { name: facts.loan.name, kind: 'business', lenderId: await party({ name: facts.loan.lender, state: spec.state, city: spec.city, pincode: spec.pincode, creditDays: 0 }, 'supplier'), accountNumber: '000012340001', principal: money(facts.loan.principal), annualRate: facts.loan.rate, months: facts.loan.months, startDate: `${monthBack(7)}-05`, firstDueDate: `${monthBack(6)}-05`, secured: true, receivedInLedgerId: bank, notes: 'Taken to buy equipment' });
    for (const a of facts.assets) {
      const category = made.get(a.category)!;
      const date = `${monthBack(a.monthsAgo)}-12`;
      await post('/fixed-assets/assets', { name: a.name, categoryId: category.id, purchaseDate: date, putToUseDate: date, cost: money(a.cost), method: 'slm', lifeYears: a.life, location: a.where });
      await post('/accounting/vouchers', { type: 'payment', date, narration: `Bought: ${a.name}`, lines: [{ ledgerId: category.assetLedgerId ?? category.assetLedger?.id, debit: money(a.cost) }, { ledgerId: bank, credit: money(a.cost) }], post: true });
    }
    for (let back = 6; back >= 1; back -= 1) {
      const loan = await get(`/loans/${received.id}`);
      const [due] = loan.upcoming as [Json];
      await post(`/loans/${received.id}/repayments`, { kind: 'emi', date: due.dueDate, principal: due.principal, interest: due.interest, paidFromLedgerId: bank, version: loan.version });
    }
    await post('/fixed-assets/depreciation/runs', { to: lastDayOf(monthBack(1)), narration: 'Depreciation up to last month' });
  });
  await step('share accounts', has('/shares/scrips'), async () => {
    for (const [n, s] of facts.shares.entries()) {
      const scrip = await post('/shares/scrips', { name: s.name, kind: s.kind });
      await post('/shares/trades', { kind: 'buy', scripId: scrip.id, portfolio: 'investment', date: ago(120 - n * 20), reference: `CN-${410 + n}`, moneyLedgerId: bank, charges: '45.00', stt: '20.00', quantity: String(s.quantity), rate: money(s.buy) });
      await post('/shares/trades', { kind: 'sell', scripId: scrip.id, portfolio: 'investment', date: ago(30 - n * 5), reference: `CN-${520 + n}`, moneyLedgerId: bank, charges: '38.00', stt: '15.00', quantity: String(Math.round(s.quantity / 4)), rate: money(s.now) });
      if (n === 1) await post('/shares/trades', { kind: 'dividend', scripId: scrip.id, portfolio: 'investment', date: ago(40), moneyLedgerId: bank, amount: '900.00' });
      const fresh = rowsOf(await get('/shares/scrips')).find((x) => x.id === scrip.id);
      await put(`/shares/scrips/${scrip.id}/price`, { price: money(s.now), date: now, version: fresh.version });
    }
  });
  await step('trading accounts', has('/trading-accounts'), async () => {
    for (const t of facts.tradingAccounts) {
      const made = await post('/trading-accounts', { name: t.name });
      await put('/trading-accounts/items', { ids: await Promise.all(t.codes.map(async (code) => (await item(code)).id)), accountId: made.id });
    }
  });

  // ---- people, customers to be, projects
  await step('leads', has('/crm/leads'), async () => {
    const stages: Json[] = rowsOf(await get('/crm/stages'));
    for (const [n, l] of facts.leads.entries()) {
      const lead = await post('/crm/leads', { name: l.name, contactName: l.contact, phone: `000000020${n}`, email: `${l.contact.split(' ')[0]!.toLowerCase()}.lead@example.com`, city: l.city, source: l.source, expectedValue: money(l.value), expectedOn: addDays(now, 12 + n * 9), notes: l.note, items: [{ itemId: [first, second, third][n % 3]!.id, quantity: String(10 + n * 5), rate: money(Number([first, second, third][n % 3]!.saleRate)) }] });
      await post(`/crm/leads/${lead.id}/activities`, { kind: n % 2 ? 'meeting' : 'call', note: l.note });
      if (n < 3) await post(`/crm/leads/${lead.id}/activities`, { kind: 'follow_up', note: `Call ${l.contact.split(' ')[0]} about the price`, dueOn: addDays(now, n * 2) });
      const stage = n === 4 ? stages.find((s) => (s.kind ?? s.outcome) === 'lost') : stages.filter((s) => !['won', 'lost'].includes(s.kind ?? s.outcome))[n];
      if (stage && n > 0) await post(`/crm/leads/${lead.id}/stage`, { stageId: stage.id, ...(n === 4 ? { lostReason: l.note } : {}), version: (await get(`/crm/leads/${lead.id}`)).version });
    }
  });
  await step('payroll', has('/payroll/employees'), async () => {
    for (const [n, p] of facts.people.entries()) {
      const made = await post('/payroll/employees', { code: `E${101 + n}`, name: p.name, designation: p.role, department: p.department, phone: `000000030${n}`, joinedOn: addDays(start, -400 + n * 60), bankAccount: `3000000000${10 + n}`, ifsc: spec.bank.ifsc, pfOn: true, esiOn: p.basic + p.hra + p.special <= 21_000, professionalTax: '200.00' });
      await post(`/payroll/employees/${made.id}/pay`, { effectiveFrom: start, basic: money(p.basic), hra: money(p.hra), special: money(p.special) });
    }
    // The salaries of these two months were entered as one plain expense: that entry makes way for the payslips.
    const spent = rowsOf(await get('/expenses?pageSize=100&search=Staff%20salaries'));
    for (const back of [2, 1]) {
      const month = monthBack(back);
      const plain = spent.find((e) => e.date.startsWith(month) && e.status === 'posted');
      if (plain) await post(`/expenses/${plain.id}/void`, { expectedVersion: plain.version ?? (await get(`/expenses/${plain.id}`).then((e) => (e.document ?? e).version)), reason: 'Entered through payroll instead' });
      let run = await post('/payroll/runs', { month });
      await post(`/payroll/runs/${run.id}/approve`, { version: run.version });
      run = await get(`/payroll/runs/${run.id}`);
      await post(`/payroll/runs/${run.id}/payments`, { what: 'salary', date: lastDayOf(month), paidFromLedgerId: bank, reference: `SAL-${month}`, version: run.version });
      if (back === 2) {
        run = await get(`/payroll/runs/${run.id}`);
        await post(`/payroll/runs/${run.id}/payments`, { what: 'pf', date: `${monthBack(1)}-14`, paidFromLedgerId: bank, reference: `PF-${month}`, version: run.version });
      }
    }
  });
  await step('projects', has('/projects'), async () => {
    const work = await service();
    const people = [];
    for (const [n, p] of facts.people.slice(0, 2).entries()) people.push(await post('/projects/people', { name: p.name, billRate: money(facts.service.rate + n * 100), costRate: money(180 + n * 40) }));
    const main = await post('/projects', { name: facts.project.name, customerId: regular, billing: 'time', startOn: ago(50), endOn: addDays(now, 30), contractValue: money(facts.project.value), budgetCost: money(facts.project.costs), budgetHours: '240', notes: facts.project.note });
    const other = await post('/projects', { name: facts.project.second, customerId: outside, billing: 'fixed', startOn: ago(25), endOn: addDays(now, 45), contractValue: money(facts.project.value * 0.6), budgetCost: money(facts.project.costs * 0.6), budgetHours: '120' });
    const billed: string[] = [];
    for (let n = 0; n < 14; n += 1) {
      const entry = await post('/projects/time', { projectId: (n % 4 === 3 ? other : main).id, personId: people[n % 2]!.id, date: ago(40 - n * 2), hours: String(5 + (n % 4)), note: ['Measured the site', 'Work on the first floor', 'Fitting and testing', 'Finishing work'][n % 4], billable: true });
      if (n < 7 && n % 4 !== 3) billed.push(entry.id);
    }
    const made = await post(`/projects/${main.id}/invoice`, { itemId: work.id, timeIds: billed, description: 'Work done up to last month' });
    const draft = made.document ?? made;
    if (draft.id && draft.version) await post(`/sales/invoices/${draft.id}/post`, { expectedVersion: draft.version, confirmed: true });
  });

  // ---- buying with approval, making, job work
  await step('purchase requests', has('/procurement/requisitions'), async () => {
    const wantedItem = await item(facts.requisition.code);
    const buyRate = money(Number(wantedItem.purchaseRate));
    const ask = async (title: string, quantity: number): Promise<Json> => post('/procurement/requisitions', { title, neededBy: addDays(now, 12), lines: [{ itemId: wantedItem.id, quantity: String(quantity), rate: buyRate }] });
    await put('/procurement/settings', { autoApproveBelow: '5000.00', allowSelfApproval: true, quantityTolerance: '2', rateTolerance: '1', holdBills: true });
    let done = await ask(facts.requisition.title, facts.requisition.quantity);
    done = await post(`/procurement/requisitions/${done.id}/submit`, { version: done.version });
    if (done.status === 'submitted' || done.status === 'pending') done = await post(`/procurement/requisitions/${done.id}/decision`, { approve: true, version: done.version });
    const ordered = await post(`/procurement/requisitions/${done.id}/order`, { supplierId: supplierA });
    const orderId = ordered.orderId ?? ordered.order?.id ?? ordered.document?.id ?? ordered.id;
    let order = await get(`/purchase/orders/${orderId}`);
    order = order.document ?? order;
    if (order.status === 'draft') {
      order = await post(`/purchase/orders/${orderId}/issue`, { expectedVersion: order.version });
      order = order.document ?? order;
    }
    await post('/procurement/receipts', { orderId, date: ago(0), deliveryNote: 'DN-3308', godownId: mainGodown, lines: [{ orderLineId: order.lines[0].id, received: String(facts.requisition.quantity - 2), rejected: '2', reason: 'Broken packing' }] });
    const billed = await post(`/procurement/orders/${orderId}/bill`);
    const draft = billed.document ?? billed;
    const { document: full } = await get(`/purchase/bills/${draft.id ?? draft.billId}`).then((d) => ({ document: d.document ?? d }));
    // The supplier charged for the broken pieces too, so the bill differs from what came in and waits for a decision.
    await put(`/purchase/bills/${full.id}`, { expectedVersion: full.version, supplierId: supplierA, date: now, supplierBillNumber: billNo(60), supplierBillDate: now, lines: (full.lines as Json[]).map((l) => ({ itemId: l.itemId ?? l.item?.id, quantity: String(facts.requisition.quantity), rate: l.rate, taxRateId: l.taxRateId, ...(l.source?.lineId ? { sourceLineId: l.source.lineId } : {}) })) });
    const waiting = await ask('Spare stock for the showroom', 15);
    await post(`/procurement/requisitions/${waiting.id}/submit`, { version: waiting.version });
    await ask('Office supplies for next quarter', 4);
  });
  await step('manufacturing', has('/manufacturing/recipes'), async () => {
    const product = await item(facts.made.product);
    const needs: Array<{ item: Json; each: number }> = [];
    const buy: object[] = [];
    for (const need of facts.made.needs) {
      const material = await item(need.item);
      needs.push({ item: material, each: need.each });
      buy.push(line(material, need.each * facts.made.quantity * 2, Number(material.purchaseRate)));
    }
    await bill(supplierB, ago(34), 40, buy);
    const recipe = await post('/manufacturing/recipes', { itemId: product.id, makes: '1', notes: 'Checked by the workshop head', lines: needs.map((n) => ({ itemId: n.item.id, quantity: String(n.each), wastePercent: '0' })) });
    const done = await post('/manufacturing/orders', { recipeId: recipe.id, quantity: String(facts.made.quantity), dueOn: ago(15), fromGodownId: mainGodown, toGodownId: mainGodown });
    await post(`/manufacturing/orders/${done.id}/materials`, { kind: 'issue', date: ago(28), note: 'Taken from the store', lines: needs.map((n) => ({ itemId: n.item.id, quantity: String(n.each * facts.made.quantity) })) });
    await post(`/manufacturing/orders/${done.id}/finish`, { date: ago(20), quantity: String(facts.made.quantity), extraCost: money(facts.made.labour), takeMaterials: false, last: true, note: 'All pieces passed the check' });
    const open = await post('/manufacturing/orders', { recipeId: recipe.id, quantity: String(facts.made.quantity / 2), dueOn: addDays(now, 8), fromGodownId: mainGodown, toGodownId: mainGodown });
    await post(`/manufacturing/orders/${open.id}/materials`, { kind: 'issue', date: ago(2), lines: needs.map((n) => ({ itemId: n.item.id, quantity: String((n.each * facts.made.quantity) / 2) })) });
    await invoice(fourth, ago(10), [line(product, Math.ceil(facts.made.quantity / 3))]);
  });
  await step('job work', has('/job-work/orders'), async () => {
    const worker = await party(facts.jobWorker, 'both');
    const product = await item(facts.jobWork.product);
    const materials = await Promise.all(facts.jobWork.needs.map(async (n) => ({ item: await item(n.code), quantity: n.each * facts.jobWork.quantity })));
    await bill(supplierC, ago(45), 45, materials.map((m) => line(m.item, m.quantity, Number(m.item.purchaseRate))));
    const lines = materials.map((m) => ({ itemId: m.item.id, quantity: String(m.quantity) }));
    const sent = await post('/job-work/orders', { side: 'sent', partyId: worker, itemId: product.id, quantity: String(facts.jobWork.quantity), rate: money(facts.jobWork.rate), dueOn: addDays(now, 6), notes: 'Finish as in the sample piece', materials: lines });
    await post(`/job-work/orders/${sent.id}/goods`, { kind: 'material', date: ago(17), reference: 'JC-071', lines });
    const half = Math.floor(facts.jobWork.quantity / 2);
    await post(`/job-work/orders/${sent.id}/finish`, { date: ago(6), reference: 'JW-19', quantity: String(half), charge: money(half * facts.jobWork.rate), used: materials.map((m) => ({ itemId: m.item.id, quantity: String((m.quantity / facts.jobWork.quantity) * half) })) });
    const material = await item(facts.jobReceived.material);
    const finished = await item(facts.jobReceived.product);
    const got = await post('/job-work/orders', { side: 'received', partyId: late, itemId: finished.id, quantity: String(facts.jobReceived.quantity), rate: money(facts.jobReceived.rate), dueOn: addDays(now, 11), materials: [{ itemId: material.id, quantity: String(facts.jobReceived.quantity) }] });
    await post(`/job-work/orders/${got.id}/goods`, { kind: 'material', date: ago(8), reference: 'CH-204', lines: [{ itemId: material.id, quantity: String(facts.jobReceived.quantity) }] });
  });

  // ---- shop counter, foreign currency, market yard, online shops
  await step('shop counter', has('/pos/sales'), async () => {
    await put('/pos/settings', { cashLedgerId: cash, upiLedgerId: bank, cardLedgerId: bank, maxDiscountPercent: '10', receiptNote: 'Thank you. Goods can be changed within 7 days with this bill.' });
    const shift = await post('/pos/shifts', { openingCash: '2000.00' });
    let inCash = 0;
    let last: Json;
    for (const [n, method] of (['cash', 'upi', 'cash', 'card', 'upi'] as const).entries()) {
      const lines = [{ itemId: [first, second, third][n % 3]!.id, quantity: String(1 + (n % 2)) }, ...(n > 2 ? [{ itemId: first.id, quantity: '1' }] : [])].filter((l, i, list) => list.findIndex((x) => x.itemId === l.itemId) === i);
      const quote = await post('/pos/quote', { lines });
      const total = quote.total ?? quote.grandTotal;
      last = await post('/pos/sales', { lines, clientRef: randomUUID(), total, tenders: [{ method, amount: total, ...(method === 'cash' ? {} : { reference: `00000000${4100 + n}` }) }] });
      if (method === 'cash') inCash += Number(total);
    }
    void last;
    const open = await get(`/pos/shifts/${shift.id}`).catch(() => shift);
    await post(`/pos/shifts/${open.id}/close`, { countedCash: money(2_000 + inCash), note: 'Counted by the shop manager' });
  });
  const foreignParty = async (name: string, city: string, partyType: string): Promise<string> => {
    const known = parties.find((p) => p.name === name);
    if (known) return known.id;
    const made = await post('/masters/parties', { name, partyType, stateCode: '96', ...(city ? { city } : {}), creditDays: 45 });
    parties.push(made);
    return made.id;
  };
  await step('foreign currency', has('/multicurrency/documents'), async () => {
    const a = facts.abroad;
    const buyer = await foreignParty(a.name, a.city, 'customer');
    await put('/multicurrency/rates', { currency: a.currency, onDate: ago(30), rate: String(a.older) });
    await put('/multicurrency/rates', { currency: a.currency, onDate: now, rate: String(a.rate) });
    await post('/multicurrency/luts', { number: `AD270426000${spec.state}1X`, validFrom: `${fyStart}-04-01`, validTo: `${fyStart + 1}-03-31` });
    const goods = await item(a.code);
    const sold = await post('/multicurrency/documents', { kind: 'invoice', partyId: buyer, date: ago(30), dueDate: addDays(now, 15), currency: a.currency, rate: String(a.older), treatment: 'lut', country: a.country, portCode: a.port, shippingBillNumber: '0004521', shippingBillDate: ago(29), lines: [{ itemId: goods.id, quantity: String(a.quantity), rate: money(a.price) }] });
    await post(`/multicurrency/documents/${(sold.document ?? sold).id}/settlements`, { date: ago(5), foreignAmount: money((a.quantity * a.price) / 2), rate: String(a.rate), ledgerId: bank, bankCharges: '450.00', reference: 'SWIFT 0000071' });
    const usd = 88.4;
    await put('/multicurrency/rates', { currency: 'USD', onDate: ago(20), rate: String(usd) });
    const seller = await foreignParty(facts.importer.name, '', 'supplier');
    await post('/multicurrency/documents', { kind: 'bill', partyId: seller, date: ago(20), dueDate: addDays(now, 20), currency: 'USD', rate: String(usd), treatment: 'none', supplierBillNumber: 'INV-88214', country: facts.importer.country, lines: [{ itemId: (await item(facts.importer.code)).id, quantity: String(facts.importer.quantity), rate: money(facts.importer.price) }] });
    const closing = lastDayOf(monthBack(1));
    if (closing >= ago(30)) {
      await put('/multicurrency/rates', { currency: a.currency, onDate: closing, rate: money((a.rate + a.older) / 2) });
      await put('/multicurrency/rates', { currency: 'USD', onDate: closing, rate: '87.90' });
      await post('/multicurrency/revaluations', { asOf: closing });
    }
  });
  if (facts.yard) {
    const yard = facts.yard;
    await step('market yard', has('/market-yard/lots'), async () => {
      const seller = await party(yard.seller, 'supplier');
      const goods = await item(yard.item);
      const charges = [
        await post('/market-yard/charges', { name: 'Commission from the seller', side: 'seller', basis: 'percent', rate: '2.5', treatment: 'income' }),
        await post('/market-yard/charges', { name: 'Loading and labour', side: 'seller', basis: 'per_bag', rate: '6', treatment: 'payable' }),
        await post('/market-yard/charges', { name: 'Market fee', side: 'buyer', basis: 'percent', rate: '1', treatment: 'payable' }),
      ];
      const lot = await post('/market-yard/lots', { date: ago(9), sellerId: seller, itemId: goods.id, bags: yard.bags, weight: String((yard.bags * yard.kgPerBag)), vehicle: 'TN 00 AB 0000' });
      const half = yard.bags / 2;
      const sales: string[] = [];
      let current = lot;
      for (const [n, buyerId] of [fourth, regular].entries()) {
        const sold = await post(`/market-yard/lots/${lot.id}/sales`, { date: ago(8), buyerId, bags: half, weight: String(half * yard.kgPerBag), rate: money(yard.pricePerQuintal - n * 50), ratePerKg: 100, version: current.version });
        current = sold.lot ?? sold;
        sales.push((sold.sale ?? sold.sales?.at(-1) ?? sold).id);
      }
      await post('/market-yard/bills', { side: 'seller', partyId: seller, date: ago(7), saleIds: sales, charges: charges.slice(0, 2).map((c) => ({ chargeId: c.id, rate: c.rate })) });
      const newLot = await post('/market-yard/lots', { date: ago(1), sellerId: seller, itemId: goods.id, bags: yard.bags / 2, weight: String((yard.bags * yard.kgPerBag) / 2), vehicle: 'TN 00 CD 0000', note: 'Came in the evening' });
      await post(`/market-yard/lots/${newLot.id}/sales`, { date: now, buyerId: regular, bags: 10, weight: String(10 * yard.kgPerBag), rate: money(yard.pricePerQuintal + 40), ratePerKg: 100, version: newLot.version });
      await post('/market-yard/bills', { side: 'buyer', partyId: fourth, date: ago(7), saleIds: sales.slice(0, 1), charges: [{ chargeId: charges[2].id, rate: charges[2].rate }] });
    });
  }
  const settled = async (id: string): Promise<Json> => {
    let view: Json;
    await waitFor(async () => {
      view = await get(`/imports/books/${id}`);
      return ['ready', 'completed', 'undone', 'failed'].includes(view.status);
    });
    return view;
  };
  const takeIn = async (view: Json): Promise<void> => {
    await post(`/imports/books/${view.id}/confirm`, { expectedVersion: view.version });
    const done = await settled(view.id);
    if (done.status !== 'completed') throw new Error(`the file was not taken in: ${JSON.stringify(done.analysis?.blockers ?? done.errorCode)}`);
  };
  await step('books brought in', has('/imports/books?purpose=books'), async () => {
    const table = [['Account Name', 'Parent Group'], ['Staff Advances', 'Loans & Advances (Asset)'], ['Security Deposit, Electricity', 'Deposits (Asset)'], ['Professional Tax Payable', 'Current Liabilities']];
    const sent = await client.upload(companyId, '/imports/books?purpose=books', [{ name: 'accounts-from-old-software.csv', type: 'text/csv', data: csv(table) }]);
    await takeIn(await settled(sent.id));
  });
  await step('old bills brought in', has('/imports/books?purpose=documents'), async () => {
    const table = [['Invoice No', 'Date', 'Customer Name', 'Item', 'HSN', 'Qty', 'Rate', 'Taxable Value', 'CGST', 'SGST', 'Total']];
    for (let n = 0; n < 4; n += 1) {
      const sold = spec.items[n % 3]!;
      const taxable = sold.sell * (n + 1);
      const tax = (taxable * sold.gst) / 200;
      table.push([`OLD-${31 + n}`, ago(48 - n * 2).split('-').reverse().join('/'), spec.customers[n % 2]!.name, sold.name, sold.hsn, String(n + 1), money(sold.sell), money(taxable), money(tax), money(tax), money(taxable + tax * 2)]);
    }
    const sent = await client.upload(companyId, '/imports/books?purpose=documents', [{ name: 'sales-from-billing-app.csv', type: 'text/csv', data: csv(table) }]);
    await takeIn(await settled(sent.id));
  });
  await step('online shops', has('/online-sales/shops'), async () => {
    const month = monthBack(1);
    const states: Record<string, string> = { MAHARASHTRA: '27', KARNATAKA: '29', GUJARAT: '24', KERALA: '32', 'TAMIL NADU': '33', RAJASTHAN: '08' };
    const header = ['Seller Gstin', 'Invoice Number', 'Invoice Date', 'Transaction Type', 'Order Id', 'Shipment Id', 'Shipment Date', 'Order Date', 'Shipment Item Id', 'Quantity', 'Item Description', 'Asin', 'Hsn/sac', 'Sku', 'Ship From State', 'Ship To City', 'Ship To State', 'Ship To Country', 'Ship To Postal Code', 'Invoice Amount', 'Tax Exclusive Gross', 'Total Tax Amount', 'Cgst Rate', 'Sgst Rate', 'Utgst Rate', 'Igst Rate', 'Compensatory Cess Rate', 'Cgst Tax', 'Sgst Tax', 'Igst Tax', 'Utgst Tax', 'Compensatory Cess Tax', 'Tcs Cgst Rate', 'Tcs Cgst Amount', 'Tcs Sgst Amount', 'Tcs Igst Amount', 'Credit Note No', 'Credit Note Date'];
    const own = Object.entries(states).find(([, code]) => code === spec.state)![0];
    const table = facts.online.map((o, n) => {
      const sold = spec.items.find((i) => i.code === o.code)!;
      const taxable = o.pieces * sold.sell;
      const tax = (taxable * sold.gst) / 100;
      const same = o.state === own;
      const row: Record<string, string> = {
        'Seller Gstin': gstinOf(spec.state, spec.pan), 'Invoice Number': `ON-${701 + n}`, 'Invoice Date': `${month}-${String(4 + n * 5).padStart(2, '0')}`, 'Transaction Type': 'Shipment', 'Order Id': `000-000${n}`, 'Shipment Item Id': `X${n}`, Quantity: String(o.pieces),
        'Item Description': sold.name, 'Hsn/sac': sold.hsn, Sku: sold.code, 'Ship From State': own, 'Ship To State': o.state, 'Ship To Country': 'IN', 'Invoice Amount': money(taxable + tax), 'Tax Exclusive Gross': money(taxable), 'Total Tax Amount': money(tax),
        'Cgst Rate': same ? String(sold.gst / 200) : '0', 'Sgst Rate': same ? String(sold.gst / 200) : '0', 'Utgst Rate': '0', 'Igst Rate': same ? '0' : String(sold.gst / 100),
        'Cgst Tax': money(same ? tax / 2 : 0), 'Sgst Tax': money(same ? tax / 2 : 0), 'Igst Tax': money(same ? 0 : tax), 'Utgst Tax': '0', 'Compensatory Cess Tax': '0',
      };
      return header.map((h) => row[h] ?? '');
    });
    const uploaded = await client.upload(companyId, '/imports/books?purpose=shops', [{ name: `online-sales-${month}.csv`, type: 'text/csv', data: csv([header, ...table]) }]);
    let view = await settled(uploaded.id);
    const base = `29AAACS0000Q1C`;
    await put(`/imports/books/${view.id}/mapping`, { expectedVersion: view.version, mapping: { ...view.mapping, shop: { platform: 'amazon', name: facts.onlineShop, gstin: `${base}${gstinCheckChar(base) ?? ''}` } } });
    view = await settled(view.id);
    await takeIn(view);
  });

  // ---- tax
  await step('goods transport bills', async () => (await get('/gst/eway-bills/setup')).transporters.length > 0, async () => {
    await post('/gst/eway-bills/places', { name: spec.secondGodown, address: `Plot 21, ${spec.secondGodown}`, place: spec.city, pincode: spec.pincode, stateCode: spec.state, isDefault: false });
    await post('/gst/eway-bills/transporters', { name: 'Shubh Yatra Roadlines', transporterId: gstinOf(spec.state, 'AAJFS0000R'), phone: '0000000401' });
    await post('/gst/eway-bills/transporters', { name: 'Gati Mitra Carriers', transporterId: gstinOf(spec.state, 'AAKFG0000C'), phone: '0000000402' });
    // Large enough to need an e-way bill.
    const quantity = Math.ceil(56_000 / Number(first.saleRate));
    await bill(supplierA, ago(8), 50, [line(first, quantity, Number(first.purchaseRate))]);
    const sold = await invoice(outside, ago(2), [line(first, quantity)]);
    await put(`/gst/eway-bills/documents/${sold.id}`, { version: 0 }).catch(() => undefined);
    void sold;
  });
  await step('advances with GST', has('/gst/advances'), async () => {
    const work = await service();
    const got = await receive({ date: ago(6), counterparty: { kind: 'party', partyId: regular }, amount: '23600.00', narration: 'Advance for service work' });
    await post('/gst/advances', { voucherId: got.voucherId ?? got.voucher?.id, placeOfSupply: spec.state, taxRateId: work.taxRateId, gross: '23600.00', note: 'Advance for service work' });
  });
  await step('TDS and TCS', async () => Boolean((await get('/tds/settings')).tan), async () => {
    const { version: v } = await get('/tds/settings');
    await put('/tds/settings', { tan: { '27': 'PNES00000K', '33': 'CHEA00000D', '24': 'AHMS00000F' }[spec.state] ?? 'PNES00000K', responsibleName: facts.people[0]!.name, responsibleDesignation: 'Manager', expectedVersion: v });
    const contractor = await party(facts.contractor, 'supplier');
    await put(`/tds/parties/${contractor}`, { kind: 'tds', sectionCode: '1023' });
    const owed = rowsOf(await get('/expenses?pageSize=50&paymentMode=payable')).find((e) => (e.party?.id ?? e.partyId) === contractor || e.party?.name === facts.contractor.name);
    if (owed) await post('/tds/entries', { clientRef: randomUUID(), kind: 'tds', partyId: contractor, sectionCode: '1023', sourceType: 'expense', sourceId: owed.id, deductionDate: owed.date, base: money(facts.contractor.amount), post: true });
    const older = await post('/tds/entries', { clientRef: randomUUID(), kind: 'tds', partyId: contractor, sectionCode: '1023', sourceType: 'manual', deductionDate: `${monthBack(2)}-16`, base: '48000.00', note: 'Labour bill of that month', post: true });
    await post('/tds/deposits', { clientRef: randomUUID(), kind: 'tds', entryIds: [(older.entry ?? older).id], depositDate: `${monthBack(1)}-06`, bankLedgerId: bank, bsrCode: '0000123', challanSerial: '00417', post: true });
    const sold = rowsOf(await get(`/sales/invoices?status=posted&pageSize=50&customerId=${late}`)).find((i) => Number(i.grandTotal) > 5_000);
    if (sold) await post('/tds/held-back', { clientRef: randomUUID(), partyId: late, invoiceId: sold.id, heldOn: now, tax: money(Math.round(Number(sold.grandTotal) * 0.001)), note: 'Held back by the customer', post: true });
  });
  await step('tax notices', has('/notices'), async () => {
    const n = facts.notice;
    const made = await post('/notices', { tax: n.tax, subject: n.subject, reference: `NTC/${now.slice(0, 4)}/0041`, section: n.section, period: `${fyStart}-${String(fyStart + 1).slice(2)}`, receivedOn: ago(9), replyBy: addDays(now, 12), ...(Number(n.demand) ? { demand: n.demand } : {}), notes: 'Collect the bills of that month before replying.' });
    await client.upload(companyId, `/notices/${made.id}/files`, [{ name: 'notice.pdf', type: 'application/pdf', data: pdf(['SAMPLE NOTICE - NOT REAL', n.subject, `Section ${n.section}`, `Reply by ${addDays(now, 12)}`]) }]).catch(() => undefined);
    let old = await post('/notices', { tax: 'gst', subject: 'Late fee for one return', reference: `NTC/${now.slice(0, 4)}/0017`, section: '47', receivedOn: ago(80), replyBy: ago(50), demand: '500.00' });
    old = await post(`/notices/${old.id}/reply`, { repliedOn: ago(60), reply: 'The late fee was paid with the next return.', version: old.version });
    await post(`/notices/${old.id}/close`, { closedOn: ago(45), outcome: 'paid', outcomeNote: 'Paid with the next return', version: old.version });
  });
  await step('GSTR-2B', has('/gst/gstr2b/uploads'), async () => {
    const uploads: string[] = [];
    for (const back of [2, 1]) {
      const month = monthBack(back);
      const [year, mm] = month.split('-') as [string, string];
      const bills = rowsOf(await get(`/purchase/bills?status=posted&pageSize=100&dateFrom=${month}-01&dateTo=${lastDayOf(month)}`)).filter((b) => b.date.startsWith(month));
      const bySupplier = new Map<string, { name: string; inv: object[] }>();
      for (const [n, b] of bills.entries()) {
        const full = await get(`/purchase/bills/${b.id}`).then((d) => d.document ?? d);
        // The number written on the bill, so that the two sides match even where the supplier's own number was corrected later.
        const gstin: string | null = full.supplierSnapshot?.gstin ?? null;
        if (!gstin || (back === 1 && n === bills.length - 1)) continue; // The last one is missing in the file, as happens when a supplier files late.
        const mine = bySupplier.get(gstin) ?? { name: String(b.supplier?.name ?? ''), inv: [] as object[] };
        const slip = back === 1 && n === 1 ? 100 : 0; // One supplier typed Rs 100 too little, so there is a difference to look into.
        const items = full.lines.map((l: Json, i: number) => ({
          num: i + 1, rt: Number(l.taxRate?.rate ?? 0), txval: Number(l.taxableAmount) - (i === 0 ? slip : 0), cgst: Number(l.cgstAmount), sgst: Number(l.sgstAmount), igst: Number(l.igstAmount), cess: Number(l.cessAmount),
        }));
        mine.inv.push({ inum: full.supplierBillNumber, typ: 'R', dt: b.date.split('-').reverse().join('-'), val: Number(full.grandTotal ?? b.grandTotal) - slip, pos: spec.state, rev: 'N', itcavl: 'Y', items });
        bySupplier.set(gstin, mine);
      }
      const extra = gstinOf(spec.state, 'AAJFS0000R');
      bySupplier.set(extra, { name: 'Shubh Yatra Roadlines', inv: [{ inum: `SY/${back}18`, typ: 'R', dt: `17-${mm}-${year}`, val: 4_720, pos: spec.state, rev: 'N', itcavl: 'Y', items: [{ num: 1, rt: 18, txval: 4_000, cgst: 360, sgst: 360, igst: 0, cess: 0 }] }] });
      const next = `14-${monthBack(back - 1).slice(5)}-${monthBack(back - 1).slice(0, 4)}`;
      const file = { data: { gstin: gstinOf(spec.state, spec.pan), rtnprd: `${mm}${year}`, gendt: next, docdata: { b2b: [...bySupplier].map(([ctin, s]) => ({ ctin, trdnm: s.name, supprd: `${mm}${year}`, supfildt: next, inv: s.inv })) } } };
      const sent = await client.upload(companyId, '/gst/gstr2b/uploads', [{ name: `gstr2b-${month}.json`, type: 'application/json', data: Buffer.from(JSON.stringify(file)) }]);
      uploads.push((sent.upload ?? sent).id);
    }
    await waitFor(async () => rowsOf(await get('/gst/gstr2b/uploads')).filter((u) => uploads.includes(u.id)).every((u) => ['completed', 'parsed', 'failed', 'ready', 'processed'].includes(u.status)));
  });
  await step('filed returns', async () => (await get(`/gst/returns?fy=${fyStart}`)).periods.some((p: Json) => p.gstr1.status !== 'open'), async () => {
    const periods: Json[] = (await get(`/gst/returns?fy=${fyStart}`)).periods.filter((p: Json) => p.period <= monthBack(2));
    for (const p of periods) {
      // The credit is set off and the rest paid from the bank, as before every GSTR-3B.
      const draft = async (body: object): Promise<void> => {
        const made = await post(`/gst/gstr3b/${p.period}/vouchers`, body);
        const id = made.voucher?.id ?? made.voucherId ?? made.id;
        await post(`/accounting/vouchers/${id}/post`, { expectedVersion: (await get(`/accounting/vouchers/${id}`)).version });
      };
      const { t61 } = await get(`/gst/gstr3b?period=${p.period}`);
      const due: string = p.gstr3b.due.date < now ? p.gstr3b.due.date : now;
      if (Number(t61.liability.other.igst) + Number(t61.liability.other.cgst) > 0) await draft({ kind: 'setoff' });
      if (Number(t61.cashPayable.total) > 0) await draft({ kind: 'payment', date: due, bankLedgerId: bank, challanNumber: `${p.period.replace('-', '')}00000${spec.state}` });
      for (const type of ['gstr1', 'gstr3b'] as const) {
        const prepared = await post(`/gst/returns/${type}/${p.period}/prepare`, { expectedVersion: (await get(`/gst/returns/${type}/${p.period}`)).version });
        await post(`/gst/returns/${type}/${p.period}/file`, { expectedVersion: prepared.version, filedOn: p[type].due.date < now ? p[type].due.date : now, arn: `AA${spec.state}${p.period.slice(5)}${p.period.slice(2, 4)}00000${type === 'gstr1' ? '1' : '3'}X` });
      }
    }
  });

  // ---- following up, papers, settings
  await step('payment follow-ups', has('/payment-tracking/follow-ups'), async () => {
    const assignedTo = must(rowsOf(await get('/crm/people'))[0], 'Someone to follow up').id;
    await post('/payment-tracking/receivables/follow-ups', { partyId: late, dueOn: addDays(now, 1), note: 'Promised to pay by the end of the week. Call again.', assignedTo });
    const done = await post('/payment-tracking/receivables/follow-ups', { partyId: fourth, dueOn: now, note: 'Asked for a copy of the last two bills.', assignedTo });
    await post(`/payment-tracking/receivables/follow-ups/${done.id}/close`, { outcome: 'done', expectedVersion: done.version });
    await post('/payment-tracking/payables/follow-ups', { partyId: supplierC, dueOn: addDays(now, 4), note: 'Ask for ten more days to pay.', assignedTo });
  });
  await step('payment reminder', has('/payment-tracking/reminders'), () => post('/payment-tracking/reminders', { partyId: late, to: ['accounts.customer@example.com'], subject: `Payment due to ${spec.name}`, body: 'Dear customer,\n\nSome of our bills are past their due date. Please pay them this week, or tell us if anything is unclear.\n\nThank you.', includeOpenItems: true }));
  await step('files', has('/files'), async () => {
    const file = (folder: string, name: string, lines: string[]) => client.upload(companyId, '/files', [{ name, type: 'application/pdf', data: pdf(['SAMPLE PAPER - NOT REAL', ...lines]) }], { folder });
    await file('registration', 'gst-registration-certificate.pdf', ['Registration certificate', spec.legalName, `GSTIN ${gstinOf(spec.state, spec.pan)}`]);
    await file('agreements', 'rent-agreement.pdf', ['Rent agreement', spec.legalName, spec.address, `Monthly rent: Rs ${spec.rent}`]);
    await file('loans', 'loan-sanction-letter.pdf', [facts.loan.name, facts.loan.lender, `Amount: Rs ${facts.loan.principal}`]);
    await file('insurance', 'stock-insurance.pdf', ['Stock insurance policy', spec.legalName, `Valid up to ${fyStart + 1}-03-31`]);
  });
  await step('approval levels', async () => rowsOf(await get('/settings/approval-rules')).length > 0, async () => {
    const roles = rowsOf(await get('/roles'));
    await post('/settings/approval-rules', { name: 'Large purchase bills', route: 'practice', documentType: 'purchase_bill', minAmount: '200000.00', maxAmount: null, isActive: true, roleIds: [must(roles.find((r) => r.slug === 'ca-owner'), 'The role').id] });
  });
  await step('locked entry', async () => rowsOf((await get('/accounting/audit-lock')).locks).length > 0, async () => {
    const [entry] = rowsOf(await get('/accounting/vouchers?type=journal&status=posted&pageSize=50')).filter((v) => String(v.narration).startsWith('Festival bonus'));
    await put('/accounting/audit-lock/password', { next: password });
    await post('/accounting/audit-lock/locks', { kind: 'voucher', voucherId: must(entry, 'The bonus entry').id, note: 'Checked by the auditor', password });
  });
}

/** For work that another program of the app finishes, such as reading a file. */
export async function waitFor(ready: () => Promise<boolean>): Promise<void> {
  for (let n = 0; n < 90; n += 1) {
    if (await ready()) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('the app took too long to read the file');
}

