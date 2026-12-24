import { Decimal } from 'decimal.js';
import ExcelJS from 'exceljs';

import { VOUCHER_NAMES } from './exports.books.tally.js';
import { PROFIT_AND_LOSS, type ExportBooks } from './exports.books.types.js';

/**
 * Writes books as one workbook: Accounts, Items, Entries. BUSY and Miracle let the person match columns when they import
 * from Excel, so the titles are plain words both use. Amounts are numbers (cells hold 15 significant digits, more than any
 * 2-decimal amount below 10 lakh crore needs); names are always text, never a formula.
 */
const money = (v: string): number | null => (new Decimal(v).isZero() ? null : new Decimal(v).toNumber());
const side = (signed: string): [number | null, number | null] => {
  const v = new Decimal(signed);
  return v.isZero() ? [null, null] : v.isPositive() ? [money(signed), null] : [null, money(v.abs().toFixed(2))];
};
const NUMBER = '#,##0.00';

export async function toWorkbook(books: ExportBooks, withMasters: boolean): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const sheet = (name: string, titles: Array<[string, number]>): ExcelJS.Worksheet => {
    const s = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    s.columns = titles.map(([header, width]) => ({ header, width }));
    s.getRow(1).font = { bold: true };
    return s;
  };
  if (withMasters) {
    const accounts = sheet('Accounts', [
      ['Account Name', 34], ['Parent Group', 24], ['Main Group', 24], ['Opening Debit', 16], ['Opening Credit', 16], ['GSTIN', 18], ['State', 18], ['PAN', 13], ['Mobile', 15], ['Email', 26], ['Address', 36], ['City', 16], ['Pin Code', 10],
      ['Credit Days', 12], ['Bank Account No', 20], ['IFSC', 14],
    ]);
    const row = (a: ExportBooks['accounts'][number]): ExcelJS.CellValue[] => [
      a.name, a.group, a.mainGroup, ...side(a.opening), a.gstin, a.state, a.pan, a.phone, a.email, a.address.join(', ') || null, a.city, a.pincode, a.creditDays, a.bank?.accountNumber ?? null, a.bank?.ifsc ?? null,
    ];
    if (!new Decimal(books.earlierProfit).isZero()) accounts.addRow([PROFIT_AND_LOSS, 'Reserves & Surplus', 'Reserves & Surplus', ...side(books.earlierProfit)]);
    for (const a of books.accounts) accounts.addRow(row(a));
    for (const c of [4, 5]) accounts.getColumn(c).numFmt = NUMBER;

    const items = sheet('Items', [['Item Name', 34], ['Unit', 10], ['HSN Code', 12], ['GST %', 8], ['Opening Qty', 14], ['Opening Value', 16], ['Sale Price', 14], ['Purchase Price', 14]]);
    for (const i of books.items) {
      items.addRow([i.name, i.unit, i.hsn, i.gstRate ? new Decimal(i.gstRate).toNumber() : null, money(i.openingQty), money(i.openingValue), money(i.saleRate), money(i.purchaseRate)]);
    }
    items.getColumn(6).numFmt = NUMBER;
  }
  const entries = sheet('Entries', [['Date', 12], ['Voucher Type', 14], ['Voucher No', 22], ['Account', 34], ['Debit', 16], ['Credit', 16], ['Narration', 44], ['Reference', 20]]);
  for (const e of books.entries) {
    const date = new Date(`${e.date}T00:00:00Z`);
    for (const l of e.lines) entries.addRow([date, VOUCHER_NAMES[e.type], e.number, l.account, ...side(l.amount), e.narration, e.reference]);
  }
  entries.getColumn(1).numFmt = 'dd-mm-yyyy';
  for (const c of [5, 6]) entries.getColumn(c).numFmt = NUMBER;
  return Buffer.from(await book.xlsx.writeBuffer());
}
