import ExcelJS from 'exceljs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseCsv, readSheetFiles } from './imports.sheets.js';
import { readTallyFiles } from './imports.tally.js';
import { parseAmount, parseDate, parseQuantity } from './imports.values.js';
import { XmlInvalidError } from './imports.xml.js';

const fixture = (name: string): string => new URL(`../../../tests/fixtures/imports/${name}`, import.meta.url).pathname;
let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'imports-'));
});
afterAll(() => rm(dir, { recursive: true, force: true }));
const temp = async (name: string, body: string | Buffer): Promise<string> => {
  const path = join(dir, name);
  await writeFile(path, body);
  return path;
};

describe('values as old software writes them', () => {
  it.each([
    ['1,23,456.50', '123456.5'], ['(-)500', '-500'], ['500 Cr', '-500'], ['500.00 Dr', '500'], ['(250.00)', '-250'], ['₹ 1,000', '1000'], ['', '0'], ['-$10 @ ₹80/$ = -₹800.00', '-800'],
  ])('amount %s', (raw, expected) => expect(parseAmount(raw)?.toString()).toBe(expected));
  it.each(['abc', '12abc', '1.2.3'])('amount %s is unreadable, not a guess', (raw) => expect(parseAmount(raw)).toBeNull());
  it.each([
    ['20250401', '2025-04-01'], ['1-4-2025', '2025-04-01'], ['01/04/25', '2025-04-01'], ['1-Apr-2025', '2025-04-01'], ['2025-04-01', '2025-04-01'],
  ])('date %s', (raw, expected) => expect(parseDate(raw)).toBe(expected));
  it('refuses a date that does not exist', () => expect(parseDate('31-2-2025')).toBeNull());
  it('reads a quantity and refuses a compound one', () => {
    expect(parseQuantity(' 10.500 Kgs')?.toString()).toBe('10.5');
    expect(parseQuantity('2 Box = 20 Nos')?.toString()).toBe('2');
    expect(parseQuantity('1 Box 5 Pcs')).toBeNull();
  });
});

describe('Tally XML', () => {
  it('reads masters in UTF-16 with debit positive', async () => {
    const books = await readTallyFiles([fixture('tally-masters.xml')]);
    expect(books.companyName).toBe('Sharma Traders (from 1-Apr-2025)');
    expect(books.groups.find((g) => g.name === 'Transport & Freight')).toEqual({ name: 'Transport & Freight', parent: 'Indirect Expenses', standardName: null, nature: null });
    expect(books.groups.find((g) => g.name === 'Current Assets')?.parent).toBeNull();
    const of = (n: string) => books.accounts.find((a) => a.name === n);
    expect(of('Cash')?.opening).toBe('25000.00');
    expect(of('Proprietor Capital')?.opening).toBe('-150000.00');
    expect(of('Profit & Loss A/c')?.group).toBeNull();
    expect(of('Asha Stores')).toMatchObject({ gstin: '27AAPFU0939F1ZV', state: 'Maharashtra', address: ['12 Hill Road', 'Bandra West'], pincode: '400050', creditDays: 30 });
    expect(of('HDFC Bank')?.bank).toEqual({ accountNumber: '50100012345678', ifsc: 'HDFC0000123', bankName: 'HDFC Bank' });
    expect(books.items[0]).toMatchObject({ name: 'Steel Bottle 1L', unit: 'Nos', hsn: '73239390', gstRate: '18', openingQty: '100', openingValue: '20000.00' });
  });

  it('reads vouchers: item invoices, own voucher types, and what is left out', async () => {
    const books = await readTallyFiles([fixture('tally-masters.xml'), fixture('tally-daybook.xml')]);
    expect(books.skipped).toEqual({ cancelled: 1, notAccounting: 1, stockCounts: 0 });
    const sale = books.entries.find((e) => e.typeName === 'Counter Sales')!;
    expect(sale).toMatchObject({ type: 'sales', date: '2025-04-10', number: '1', narration: 'Bottles & delivery', sourceKey: 'd7f1-S1' });
    expect(sale.lines).toEqual([
      { account: 'Asha Stores', amount: '3540.00' },
      { account: 'Output CGST', amount: '-270.00' },
      { account: 'Output SGST', amount: '-270.00' },
      { account: 'Sales GST 18%', amount: '-3000.00' },
    ]);
    expect(sale.stock).toEqual([{ item: 'Steel Bottle 1L', direction: 'out', quantity: '10', value: '3000.00' }]);
    expect(books.entries.find((e) => e.type === 'purchase')).toMatchObject({ reference: 'VS/88', referenceDate: '2025-04-04' });
  });

  it('refuses a file that is cut short, and one that declares entities', async () => {
    await expect(readTallyFiles([await temp('cut.xml', '<ENVELOPE><BODY><LEDGER NAME="A"><PARENT>Cash')])).rejects.toBeInstanceOf(XmlInvalidError);
    await expect(readTallyFiles([await temp('dtd.xml', '<!DOCTYPE x [<!ENTITY a "b">]><ENVELOPE>&a;</ENVELOPE>')])).rejects.toBeInstanceOf(XmlInvalidError);
  });
});

describe('spreadsheets', () => {
  it('reads quoted CSV cells', () => expect(parseCsv('a,"b ""x"", c"\r\n1,"two\nlines"\n')).toEqual([['a', 'b "x", c'], ['1', 'two\nlines']]));

  it('finds the title row and recognises an account list with Dr/Cr columns', async () => {
    const path = await temp('accounts.csv', 'Sharma Traders\nList of accounts\n\nAccount Name,Parent Group,Op. Bal. Dr,Op. Bal. Cr,GSTIN\nCash,Cash-in-Hand,"25,000.00",,\nCapital,Capital Account,,25000,\nTotal,,25000,25000,\n');
    const { books, sheets } = await readSheetFiles([{ name: 'accounts.csv', path, extension: 'csv' }], []);
    expect(sheets[0]).toMatchObject({ kind: 'accounts', headerRow: 4, missing: [] });
    expect(books.accounts.map((a) => [a.name, a.group, a.opening])).toEqual([['Cash', 'Cash-in-Hand', '25000.00'], ['Capital', 'Capital Account', '-25000.00']]);
  });

  it('groups day-book rows into entries when only the first row carries the date and number', async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Vouchers');
    sheet.addRows([
      ['Date', 'Vch Type', 'Vch No', 'Account', 'Debit', 'Credit', 'Narration'],
      [new Date(Date.UTC(2025, 3, 5)), 'Pymt', '1', 'Rent', 5000, null, 'April rent'],
      [null, null, null, 'Cash', null, 5000, null],
      ['06-04-2025', 'Rcpt', '1', 'Cash', 700.1, null, null],
      [null, null, null, 'Asha Stores', null, 700.1, null],
    ]);
    const path = join(dir, 'vouchers.xlsx');
    await book.xlsx.writeFile(path);
    const { books } = await readSheetFiles([{ name: 'vouchers.xlsx', path, extension: 'xlsx' }], []);
    expect(books.entries.map((e) => [e.type, e.date, e.number, e.lines])).toEqual([
      ['payment', '2025-04-05', '1', [{ account: 'Rent', amount: '5000.00' }, { account: 'Cash', amount: '-5000.00' }]],
      ['receipt', '2025-04-06', '1', [{ account: 'Cash', amount: '700.10' }, { account: 'Asha Stores', amount: '-700.10' }]],
    ]);
  });

  it('recognises the columns again when only the kind or the title row was chosen', async () => {
    const path = await temp('late.csv', 'Item Name,Unit\nold,old\nName,Group\nCash,Cash-in-Hand\n');
    const file = { name: 'late.csv', path, extension: 'csv' as const };
    const { books, sheets } = await readSheetFiles([file], [{ sheet: '1:csv', kind: 'accounts', headerRow: 3, columns: {} }]);
    expect(sheets[0]).toMatchObject({ kind: 'accounts', columns: { name: 0, group: 1 }, missing: [] });
    expect(books.accounts).toMatchObject([{ name: 'Cash', group: 'Cash-in-Hand' }]);
  });

  it('reports the columns it could not recognise and uses the ones the person picks', async () => {
    const path = await temp('odd.csv', 'Khata,Kahan,Baki\nCash,Cash-in-Hand,100\n');
    const file = { name: 'odd.csv', path, extension: 'csv' as const };
    expect((await readSheetFiles([file], [])).sheets[0]).toMatchObject({ kind: 'skip' });
    const { books } = await readSheetFiles([file], [{ sheet: '1:csv', kind: 'accounts', headerRow: 1, columns: { name: 0, group: 1, opening: 2 } }]);
    expect(books.accounts[0]).toMatchObject({ name: 'Cash', group: 'Cash-in-Hand', opening: '100.00' });
  });
});
