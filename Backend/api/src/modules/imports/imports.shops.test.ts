import { DEFAULT_BOOK_IMPORT_MAPPING, type BookImportMapping } from '@books/shared';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ShopDocumentPayload } from './imports.books.types.js';
import type { Plan } from './imports.plan.js';
import { buildShopPlan, type ShopContext } from './imports.shops.plan.js';
import { readShopFiles } from './imports.shops.readers.js';
import { amazonB2b, amazonB2c, flipkart, MEESHO_GSTIN, meesho, otherShop, SELLER, xlsx } from '../../../tests/fixtures/online-shops/files.js';

let dir: string;
beforeAll(async () => void (dir = await mkdtemp(join(tmpdir(), 'shops-'))));
afterAll(() => rm(dir, { recursive: true, force: true }));

const CTX: ShopContext = {
  companyStateCode: '27', companyGstin: SELLER, today: '2025-07-10', fyStartMonth: 4, booksStart: '2025-04-01', lockedThrough: null, closedYears: [],
  taxRates: ['0', '3', '5', '12', '18', '28'], shops: [], held: new Map(),
};
async function plan(files: Array<[string, Buffer]>, ctx: Partial<ShopContext> = {}, mapping: Partial<BookImportMapping> = {}): Promise<Plan> {
  const stored = await Promise.all(files.map(async ([name, data], i) => {
    const path = join(dir, `${Date.now()}-${Math.random()}-${i}`);
    await writeFile(path, data);
    return { name, path, extension: name.endsWith('.csv') ? ('csv' as const) : ('xlsx' as const) };
  }));
  const map = { ...DEFAULT_BOOK_IMPORT_MAPPING, ...mapping };
  return buildShopPlan(await readShopFiles(stored, map.sheets), map, { ...CTX, ...ctx });
}
const docs = (p: Plan): ShopDocumentPayload[] => p.rows.map((r) => r.payload as ShopDocumentPayload);
const codes = (p: Plan): string[] => p.analysis.notices.map((n) => n.code);

describe('Amazon', () => {
  it('reads both reports: sales, a refund against its invoice, a cancelled number, and leaves the other registration out', async () => {
    const p = await plan([['MTR_B2C.csv', amazonB2c('2025-06')], ['MTR_B2B.csv', amazonB2b('2025-06')]]);
    expect(p.analysis.blockers).toEqual([]);
    expect(docs(p)).toMatchObject([
      { docType: 'invoice', status: 'posted', number: 'BOM7-1', date: '2025-06-02', placeOfSupply: '29', taxRegime: 'inter', taxable: '1000.00', igst: '180.00', total: '1180.00', lines: [{ hsn: '73239390', taxRate: '18' }] },
      { number: 'BOM7-2', placeOfSupply: '27', taxRegime: 'intra', cgst: '45.00', sgst: '45.00' },
      { status: 'cancelled', number: 'BOM7-3', total: '0.00', lines: [] },
      { docType: 'credit_note', number: 'BOM7-C-1', date: '2025-06-20', originalNumber: 'BOM7-1', originalDate: '2025-06-02', taxable: '200.00', igst: '36.00' },
      { number: 'BOM7-B-1', buyerGstin: '29AAACR5055K1ZK', taxable: '2100.00', igst: '365.00', lines: [{ taxRate: '18' }, { taxRate: '5', hsn: '5607' }] },
    ]);
    expect(p.analysis.shop).toMatchObject({
      recognised: 'amazon', shop: { platform: 'amazon', name: 'Amazon', gstin: null }, tcs: '4.00',
      months: [{ month: '2025-06', invoices: 3, returns: 1, cancelled: 1, sales: { taxable: '3600.00', igst: '545.00', cgst: '45.00', sgst: '45.00' }, returned: { taxable: '200.00', igst: '36.00' }, net: '3999.00' }],
    });
    expect(codes(p)).toEqual(['SHOP_GSTIN_MISSING', 'SHOP_OTHER_GSTIN', 'SHOP_ROWS_NOT_SALES', 'SHOP_FORMAT_FROM_GUIDE']);
  });

  it('counts the same file picked twice only once', async () => {
    const p = await plan([['a.csv', amazonB2b('2025-06')], ['b.csv', amazonB2b('2025-06')]]);
    expect(docs(p)).toMatchObject([{ taxable: '2100.00' }]);
  });

  it('puts a refund without a date of its own in the month of the file', async () => {
    const text = amazonB2c('2025-06').toString().replace('BOM7-1,2025-06-02,Refund', 'BOM7-0,2025-05-11,Refund').replace('BOM7-C-1,2025-06-20', 'BOM7-C-1,');
    const p = await plan([['a.csv', Buffer.from(text)]]);
    expect(docs(p).find((d) => d.docType === 'credit_note')).toMatchObject({ date: '2025-06-05', originalNumber: 'BOM7-0', originalDate: '2025-05-11' });
  });

  it('leaves out what is already here, and refuses a number used for something else', async () => {
    const held = new Map([['s1', new Map([['invoice|25-26|bom7-1', { total: '1180.00', status: 'posted' as const }], ['invoice|25-26|bom7-2', { total: '999.00', status: 'posted' as const }]])]]);
    const p = await plan([['a.csv', amazonB2c('2025-06')]], { shops: [{ id: 's1', platform: 'amazon', name: 'Amazon', gstin: null }], held });
    expect(p.rows.map((r) => [r.title, r.action, r.issues.map((i) => i.code)])).toEqual([['BOM7-1', 'skip', []], ['BOM7-2', 'create', ['NUMBER_USED']], ['BOM7-3', 'create', []], ['BOM7-C-1', 'create', []]]);
    expect(codes(p)).toContain('ALREADY_IMPORTED');
  });
});

describe('Flipkart', () => {
  it('reads sales, returns and a return that was called off, and leaves the cash back sheet', async () => {
    const p = await plan([['flipkart.xlsx', await flipkart('2025-06')]]);
    expect(p.analysis.blockers).toEqual([]);
    expect(docs(p)).toMatchObject([
      { docType: 'invoice', number: 'FAKE1-01', date: '2025-06-02', placeOfSupply: '07', igst: '54.00', buyerGstin: null, lines: [{ itemName: 'Cotton bag', hsn: '4202' }] },
      { docType: 'invoice', number: 'FAKE1-02', placeOfSupply: '27', cgst: '9.00', sgst: '9.00' },
      { docType: 'credit_note', number: 'FAKC1-01', taxable: '300.00', igst: '54.00' },
      { docType: 'invoice', number: null, taxable: '50.00', orderRef: '8' },
    ]);
    expect(p.rows[3]!.issues.map((i) => i.code)).toEqual(['SHOP_RETURN_TAKEN_BACK']);
    expect(codes(p)).toContain('SHOP_CASHBACK_NOT_READ');
  });
});

describe('Meesho', () => {
  it('joins the three files, splits the tax by state and keeps the month of the file', async () => {
    const f = await meesho('2025-06');
    const p = await plan([['tcs_sales.xlsx', f.sales], ['tcs_sales_return.xlsx', f.returns], ['Tax_invoice_details.xlsx', f.invoices]]);
    expect(p.analysis.blockers).toEqual([]);
    expect(docs(p)).toMatchObject([
      { docType: 'invoice', number: 'ms12a1', date: '2025-06-01', placeOfSupply: '32', taxRegime: 'inter', igst: '20.00', lines: [{ itemName: 'T-shirt' }] },
      { docType: 'invoice', number: 'ms12a2', date: '2025-06-05', placeOfSupply: '27', cgst: '5.00', sgst: '5.00', igst: '0.00' },
      { docType: 'credit_note', number: 'msc12a1', date: '2025-06-25', igst: '20.00' },
    ]);
    expect(p.analysis.shop?.shop).toEqual({ platform: 'meesho', name: 'Meesho', gstin: MEESHO_GSTIN });
  });

  it('works without the invoice numbers and says so; the numbers file alone is not enough', async () => {
    const f = await meesho('2025-06');
    const p = await plan([['tcs_sales.xlsx', f.sales]]);
    expect(docs(p)).toMatchObject([{ number: null, identity: 'invoice|order|900_1' }, { number: null }]);
    expect(p.analysis.notices).toContainEqual({ code: 'SHOP_NUMBERS_MISSING', params: { count: '2' } });
    expect((await plan([['Tax_invoice_details.xlsx', f.invoices]])).analysis.blockers).toEqual(['SHOP_FILE_INCOMPLETE']);
  });
});

describe('any other shop', () => {
  it('asks which shop it is, then works the tax out from the rate and the state', async () => {
    expect((await plan([['shop.csv', otherShop('2025-06')]])).analysis).toMatchObject({ blockers: ['SHOP_NOT_CHOSEN'], shop: { recognised: null } });
    const p = await plan([['shop.csv', otherShop('2025-06')]], {}, { shop: { platform: 'other', name: 'Craft Bazaar', gstin: null } });
    expect(p.analysis.blockers).toEqual([]);
    expect(docs(p)).toMatchObject([
      { docType: 'invoice', number: 'W-1', placeOfSupply: '30', igst: '36.00', total: '336.00' },
      { docType: 'credit_note', number: null, originalNumber: 'W-1', taxable: '150.00', igst: '18.00' },
    ]);
  });

  it('names the rows it cannot use', async () => {
    const rows = [['Invoice No', 'Invoice Date', 'State', 'Taxable Value', 'IGST', 'CGST', 'SGST'], ['1', '2025-06-01', 'Atlantis', 100, 18, 0, 0], ['2', '2025-06-01', 'Goa', 100, 17, 0, 0], ['3', '2025-06-01', 'Goa', 100, 18, 9, 9], ['4', '2024-06-01', 'Goa', 100, 18, 0, 0], ['5', '2025-06-01', 'Goa', 100, 0, 9, 9]];
    const p = await plan([['x.xlsx', await xlsx({ A: rows })]], {}, { shop: { platform: 'other', name: 'X', gstin: null } });
    expect(p.rows.map((r) => r.issues.filter((i) => i.code !== 'ITEM_HSN_MISSING').map((i) => `${i.severity[0]}:${i.code}`))).toEqual([['e:STATE_UNKNOWN'], [], ['e:TAX_RATE_UNKNOWN', 'e:TAX_KIND_DIFFERS'], ['e:ENTRY_BEFORE_BOOKS_START'], ['w:SHOP_TAX_KIND_ODD']]);
  });
});

it('stops when files of two shops are picked together', async () => {
  expect((await plan([['a.csv', amazonB2c('2025-06')], ['f.xlsx', await flipkart('2025-06')]])).analysis.blockers).toContain('SHOPS_MIXED');
});
