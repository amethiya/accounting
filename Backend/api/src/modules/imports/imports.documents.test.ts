import { DEFAULT_BOOK_IMPORT_MAPPING, IMPORT_SAMPLES, type ImportIssueCode } from '@books/shared';
import { Decimal } from 'decimal.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { DocumentPayload, NewItemPayload, PartyPayload } from './imports.books.types.js';
import { buildDocumentPlan, priceLine, type DocumentContext } from './imports.documents.plan.js';
import { readDocumentSheets } from './imports.documents.sheets.js';
import type { Plan, PlanRow } from './imports.plan.js';
import { seriesOf } from '../../common/number-series.js';

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'documents-'));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const context = (over: Partial<DocumentContext> = {}): DocumentContext => ({
  companyStateCode: '27', companyGstin: '27AAPFU0939F1ZV', today: '2026-01-10', fyStartMonth: 4, booksStart: '2025-04-01', lockedThrough: null, closedYears: [],
  inventoryEnabled: true, roundOffDefault: true, parties: [], items: [],
  taxRates: [['r0', '0'], ['r5', '5'], ['r12', '12'], ['r18', '18'], ['r28', '28']].map(([id, rate]) => ({ id: id!, rate: `${rate!}.0000`, cessRate: '0.0000' })),
  ledgerNames: new Set(['cash']), importedKeys: new Set(), salesNumbers: new Map(), supplierBills: new Map(), ...over,
});
let n = 0;
async function plan(csv: string, over: Partial<DocumentContext> = {}, name = 'sales.csv'): Promise<Plan> {
  n += 1;
  const path = join(dir, `${n}.csv`);
  await writeFile(path, csv.trim());
  const { rows, sheets } = await readDocumentSheets([{ name, path, extension: 'csv' }], []);
  return buildDocumentPlan(rows, DEFAULT_BOOK_IMPORT_MAPPING, context(over), sheets);
}
const docs = (p: Plan): PlanRow[] => p.rows.filter((r) => r.kind === 'invoice' || r.kind === 'bill');
const doc = (p: Plan, i = 0): DocumentPayload => docs(p)[i]!.payload as DocumentPayload;
const codes = (p: Plan, i = 0): ImportIssueCode[] => docs(p)[i]!.issues.map((x) => x.code);
const party = (p: Plan, i = 0): PartyPayload => p.rows.filter((r) => r.kind === 'account')[i]!.payload as PartyPayload;
const items = (p: Plan): NewItemPayload[] => p.rows.filter((r) => r.kind === 'item').map((r) => r.payload as NewItemPayload);

describe('reading a sales sheet', () => {
  it('groups the rows of an invoice and works the tax out from the taxable value', async () => {
    const p = await plan(`
Invoice No,Invoice Date,Customer Name,GSTIN,Place of Supply,Item Name,HSN,Qty,Unit,Rate,Taxable Value,GST %,CGST,SGST,IGST,Invoice Value
SI/101,05-06-2025,Asha Stores,29AAACR5055K1ZK,Karnataka,Steel Bottle,73239390,10,Nos,250,2500,18%,,,450,3540
SI/101,05-06-2025,Asha Stores,29AAACR5055K1ZK,Karnataka,Lunch Box,73239390,2,Nos,250,500,18%,,,90,3540
SI/102,06-06-2025,Ravi,,,Steel Bottle,73239390,1,Nos,250,250,18%,22.5,22.5,,295`);
    expect(p.analysis.blockers).toEqual([]);
    expect(docs(p).map((r) => [r.title, r.amount, r.issues.map((i) => i.code)])).toEqual([['SI/101', '3540.00', []], ['SI/102', '295.00', ['STATE_ASSUMED']]]);
    expect(doc(p)).toMatchObject({ side: 'sales', date: '2025-06-05', number: 'SI/101', placeOfSupply: '29', series: { key: 'import.si/#', seq: 101 }, roundOff: false });
    expect(doc(p).lines).toMatchObject([
      { itemName: 'Steel Bottle', quantity: '10.0000', rate: '250.0000', discount: null, taxRateId: 'r18', taxable: '2500.00', tax: '450.00' },
      { itemName: 'Lunch Box', taxable: '500.00', tax: '90.00' },
    ]);
    expect(party(p).create).toMatchObject({ name: 'Asha Stores', partyType: 'customer', gstin: '29AAACR5055K1ZK', stateCode: '29' });
    expect(items(p).map((i) => [i.create.name, i.create.itemType, i.create.hsnCode, i.create.taxRateId])).toEqual([['Steel Bottle', 'goods', '73239390', 'r18'], ['Lunch Box', 'goods', '73239390', 'r18']]);
    expect(p.analysis.documents).toEqual({ sales: { count: 2, taxable: '3250.00', tax: '585.00', total: '3835.00' }, purchases: { count: 0, taxable: '0.00', tax: '0.00', total: '0.00' } });
  });

  it('gives rows left blank to the invoice above, and skips the total line', async () => {
    const p = await plan(`
Date,Invoice No,Customer,Item,HSN,Qty,Rate,GST Rate
01/07/2025,7,Asha Stores,Pen,9608,10,10,18
,,,Ink,3215,1,100,18
Total,,,,,11,,`);
    expect(docs(p)).toHaveLength(1);
    expect(doc(p).lines.map((l) => l.itemName)).toEqual(['Pen', 'Ink']);
    expect(docs(p)[0]!.amount).toBe('236.00');
  });

  it('works from the least: a date, a customer and a total with the rate', async () => {
    const p = await plan(`
Date,Customer,Total,GST Rate
01/07/2025,Asha Stores,1180,0.18
02/07/2025,,590,18`);
    expect(doc(p).lines[0]).toMatchObject({ itemName: 'Sales at 18%', quantity: '1.0000', rate: '1000.0000', taxable: '1000.00', tax: '180.00' });
    expect(codes(p)).toEqual(['STATE_ASSUMED', 'ITEM_NOT_NAMED']);
    expect(codes(p, 1)).toContain('PARTY_NOT_NAMED');
    expect(items(p)).toHaveLength(1);
    expect(items(p)[0]!.create.itemType).toBe('service');
    expect(p.analysis.notices).toContainEqual({ code: 'APP_GIVES_NUMBERS', params: { count: '2' } });
  });

  it('finds the rate from the tax charged, and refuses a tax no rate gives', async () => {
    const p = await plan(`
Date,Bill No,Customer,Taxable Value,CGST,SGST,IGST
01/07/2025,1,A,1000,25,25,
01/07/2025,2,A,1000,,,
01/07/2025,3,A,1000,37,37,`);
    expect(doc(p).lines[0]!.taxRateId).toBe('r5');
    expect(doc(p, 1).lines[0]!.taxRateId).toBe('r0');
    expect(docs(p)[2]!.issues).toContainEqual({ code: 'TAX_RATE_UNKNOWN', severity: 'error', params: { rate: '7.4' } });
  });

  it('refuses tax of the wrong kind for the state, and takes a local sale to an outside customer', async () => {
    const p = await plan(`
Date,Bill No,Customer,GSTIN,State,Taxable Value,CGST,SGST,IGST
01/07/2025,1,A,,Maharashtra,1000,,,180
01/07/2025,2,B,29AAACR5055K1ZK,,1000,90,90,
01/07/2025,3,C,,Atlantis,1000,90,90,`);
    expect(docs(p)[0]!.issues.at(-1)).toEqual({ code: 'TAX_KIND_DIFFERS', severity: 'error', params: { charged: 'igst', state: 'Maharashtra' } });
    expect(codes(p, 1)).toEqual(['ITEM_NOT_NAMED']);
    expect(doc(p, 1).placeOfSupply).toBe('27');
    expect(codes(p, 2)).toContain('STATE_UNKNOWN');
  });

  it('says when the total in the sheet is not what the lines come to, and rounds as the sheet did', async () => {
    const p = await plan(`
Date,Bill No,Customer,Taxable Value,GST Rate,Invoice Value
01/07/2025,1,A,999.99,18,1180
01/07/2025,2,A,999.99,18,1179.99
01/07/2025,3,A,1000,18,1280`, { roundOffDefault: false });
    expect([doc(p).roundOff, docs(p)[0]!.amount]).toEqual([true, '1180.00']);
    expect([doc(p, 1).roundOff, docs(p)[1]!.amount]).toEqual([false, '1179.99']);
    expect(docs(p)[2]!.issues).toContainEqual({ code: 'TOTAL_DIFFERS', severity: 'warning', params: { sheet: '1280.00', app: '1180.00' } });
  });

  it('refuses what cannot be read, sold twice, or numbered twice', async () => {
    const p = await plan(`
Date,Bill No,Customer,Item,HSN,Qty,Rate,GST Rate
01/07/2025,1,A,Pen,9608,x,10,18
31/02/2025,2,A,Pen,9608,1,10,18
01/07/2025,3,A,Pen,9608,-1,10,18
01/07/2025,4,A,Pen,9608,1,-10,18
01/07/2025,5,A,Cap,,1,10,18
01/07/2025,6,A,Pen,9608,1,10,18
02/07/2025,6,A,Pen,9608,1,10,18
01/07/2025,7,A,Pen,9608,1,10,18
01/07/2025,8,A,Pen,9608,1,10,18
01/03/2025,9,A,Pen,9608,1,10,18
01/07/2025,10,A,Pen,9608,1,10,`, {
      salesNumbers: new Map([['25-26|7', { date: '2025-07-01', total: '11.80', live: true }], ['25-26|8', { date: '2025-07-01', total: '99.00', live: true }]]),
    });
    const errors = docs(p).map((r) => [r.title, r.action, r.issues.filter((i) => i.severity === 'error').map((i) => i.code)]);
    expect(errors).toEqual([
      ['1', 'create', ['QUANTITY_INVALID']], ['2', 'create', ['DATE_INVALID']], ['3', 'create', ['AMOUNT_NEGATIVE']], ['4', 'create', ['AMOUNT_NEGATIVE']], ['5', 'create', ['ITEM_HSN_NEEDED']],
      ['6', 'create', ['DOCUMENT_ROWS_DIFFER']], ['7', 'skip', []], ['8', 'create', ['NUMBER_USED']], ['9', 'create', ['ENTRY_BEFORE_BOOKS_START']], ['10', 'create', ['TAX_RATE_MISSING']],
    ]);
    expect(p.analysis.blockers).toEqual(['NOTHING_TO_IMPORT']);
    expect(p.rows.filter((r) => r.kind !== 'invoice')).toEqual([]);
  });

  it('knows customers by GSTIN before name', async () => {
    const parties: DocumentContext['parties'] = [
      { id: 'p1', name: 'Asha Stores', gstin: '29AAACR5055K1ZK', partyType: 'customer', stateCode: '29', active: true },
      { id: 'p2', name: 'Ravi Traders', gstin: null, partyType: 'supplier', stateCode: '27', active: true },
      { id: 'p3', name: 'Old Shop', gstin: null, partyType: 'customer', stateCode: '27', active: false },
    ];
    const p = await plan(`
Date,Bill No,Customer,GSTIN,Taxable Value,GST Rate
01/07/2025,1,Asha New Name,29AAACR5055K1ZK,100,18
01/07/2025,2,Asha Stores,27AAACR5055K1ZO,100,18
01/07/2025,3,Ravi Traders,27AAPFU0939F1ZV,100,18
01/07/2025,4,Old Shop,,100,18`, { parties, ledgerNames: new Set(['asha stores', 'ravi traders', 'old shop']) });
    expect(doc(p).partyId).toBe('p1');
    expect(docs(p)[1]).toMatchObject({ detail: 'Asha Stores (27AAACR5055K1ZO)' });
    expect(codes(p, 1)).toContain('PARTY_NAME_SHARED');
    expect(codes(p, 2)).toEqual(['PARTY_GSTIN_ADDED', 'PARTY_BECOMES_BOTH', 'ITEM_NOT_NAMED']);
    expect(p.rows.find((r) => r.targetId === 'p2')!.payload).toMatchObject({ create: null, update: { partyType: 'both', gstin: '27AAPFU0939F1ZV' } });
    expect(codes(p, 3)).toContain('PARTY_INACTIVE');
  });

  it('needs the GSTIN of the company for sales', async () => {
    expect((await plan('Date,Customer,Total,GST Rate\n01/07/2025,A,118,18', { companyGstin: null })).analysis.blockers).toContain('COMPANY_GST_MISSING');
  });
});

describe('reading a purchase sheet', () => {
  it('keeps the supplier bill number, takes tax from registered suppliers only, and knows bills already entered', async () => {
    const parties: DocumentContext['parties'] = [{ id: 's1', name: 'Metal Mart', gstin: '27AAACR5055K1ZO', partyType: 'supplier', stateCode: '27', active: true }];
    const p = await plan(`
Supplier Invoice No,Date,Supplier Name,Supplier GSTIN,Item,HSN,Qty,Rate,Taxable Value,CGST,SGST,Total,Reverse Charge
B 1,01/07/2025,Metal Mart,27AAACR5055K1ZO,Sheet,7208,3,33.33,100,9,9,118,N
B2,01/07/2025,Village Shop,,Rope,5607,1,50,50,,,50,
B3,01/07/2025,Village Shop,,Rope,5607,1,50,50,4.5,4.5,59,
,01/07/2025,Metal Mart,27AAACR5055K1ZO,Sheet,7208,1,100,100,9,9,118,
B5,01/07/2025,Metal Mart,27AAACR5055K1ZO,Sheet,7208,1,100,100,9,9,118,
B6,01/07/2025,,,Sheet,7208,1,100,100,9,9,118,`, {
      parties, supplierBills: new Map([['s1|25-26|b5', { date: '2025-07-01', total: '500.00', live: true }]]),
    }, 'purchases.csv');
    expect(docs(p)[0]).toMatchObject({ kind: 'bill', title: 'B 1', amount: '118.00', issues: [] });
    expect(doc(p)).toMatchObject({ side: 'purchases', partyId: 's1', placeOfSupply: '27', sheetTotal: '118.00', series: null });
    // 3 x 33.33 is 99.99: the price is raised so the line comes to the 100.00 in the sheet.
    expect(doc(p).lines[0]).toMatchObject({ rate: '33.3334', discount: null, taxable: '100.00' });
    expect(docs(p)[1]).toMatchObject({ amount: '50.00' });
    expect(codes(p, 1)).toEqual(['STATE_ASSUMED']);
    expect(codes(p, 2)).toContain('SUPPLIER_GSTIN_NEEDED');
    expect(codes(p, 3)).toContain('NUMBER_MISSING');
    expect(codes(p, 4)).toContain('BILL_ENTERED');
    expect(codes(p, 5)).toContain('PARTY_MISSING');
  });

  it('does not read an empty tax under reverse charge as 0%: it takes the rate of the item, or asks', async () => {
    const items: DocumentContext['items'] = [{ id: 'i1', name: 'Legal fees', code: null, hsn: '998211', isService: true, taxRateId: 'r18', active: true }];
    const p = await plan(`
Supplier Invoice No,Date,Supplier Name,Supplier GSTIN,Item,HSN,Taxable Value,CGST,SGST,IGST,Total,Reverse Charge
L1,01/07/2025,Law House,27AAACR5055K1ZO,Legal fees,998211,1000,,,,1000,Y
L2,01/07/2025,Law House,27AAACR5055K1ZO,Legal fees,998211,1000,0,0,0,1000,Y
L3,01/07/2025,Law House,27AAACR5055K1ZO,Guard,998525,1000,,,,1000,Y`, { items }, 'purchases.csv');
    for (const i of [0, 1]) {
      expect(doc(p, i).lines[0]).toMatchObject({ taxRateId: 'r18', gstRate: '18.0000', reverseCharge: true });
      expect(docs(p)[i]!.amount).toBe('1000.00');
    }
    expect(codes(p, 2)).toContain('TAX_RATE_MISSING');
  });

  it('reads a discount as it is written: 0.1 is 10%, 0.5% is half a percent', async () => {
    const p = await plan(`
Date,Bill No,Customer,Item,HSN,Qty,Rate,Discount %,GST Rate
01/07/2025,1,A,Pen,9608,1,1000,0.1,18
01/07/2025,2,A,Pen,9608,1,1000,0.5%,18
01/07/2025,3,A,Pen,9608,1,1000,10%,18`);
    expect(docs(p).map((_, i) => doc(p, i).lines[0]!.taxable)).toEqual(['900.00', '995.00', '900.00']);
  });
});

describe('the figures behind a line', () => {
  const D = (v: string | number): Decimal => new Decimal(v);
  it.each([
    ['price and value agree', 2, '50', 0, null, '100', { rate: '50.0000', discount: null }],
    ['percent discount kept', 2, '50', 10, 10, '90', { rate: '50.0000', discount: { kind: 'percent', value: '10.0000' } }],
    ['discount amount kept', 2, '50', 7, null, '93', { rate: '50.0000', discount: { kind: 'amount', value: '7.00' } }],
    ['price with tax in it is worked back', 1, '118', 0, null, '100', { rate: '100.0000', discount: null }],
    ['no price', 3, null, 0, null, '100', { rate: '33.3334', discount: null }],
    ['many units', 30000, null, 0, null, '100', { rate: '0.0034', discount: { kind: 'amount', value: '2.00' } }],
  ])('%s', (_name, quantity, price, discount, percent, taxable, expected) => {
    const got = priceLine(D(quantity), price === null ? null : D(price), D(discount), percent === null ? null : D(percent), D(taxable));
    expect(got).toEqual(expected);
  });

  it('finds the running number', () => {
    expect([...seriesOf(['INV/25-26/9', 'INV/25-26/10', '7', 'A'])]).toEqual([
      ['INV/25-26/9', { key: 'import.inv/25-26/#', seq: 9 }], ['INV/25-26/10', { key: 'import.inv/25-26/#', seq: 10 }], ['7', { key: 'import.#', seq: 7 }], ['A', { key: 'import.a', seq: 0 }],
    ]);
    expect(seriesOf(['1/25-26', '2/25-26']).get('2/25-26')).toEqual({ key: 'import.#/25-26', seq: 2 });
  });
});

describe('the sample sheets a person can download', () => {
  it('are read without a question, and make invoices and a bill', async () => {
    const over = { booksStart: '2026-04-01', today: '2026-12-01' };
    for (const [kind, made] of [['sales', ['INV-101', 'INV-102']], ['purchases', ['KM/2201']]] as const) {
      const p = await plan(`\uFEFF${IMPORT_SAMPLES[kind]}`, over, `sample-${kind}.csv`);
      expect(p.analysis.blockers, kind).toEqual([]);
      expect(p.analysis.sheets[0]).toMatchObject({ kind, missing: [] });
      expect(docs(p).map((r) => [r.title, r.issues.filter((i) => i.severity === 'error')])).toEqual(made.map((m) => [m, []]));
    }
  });
});
