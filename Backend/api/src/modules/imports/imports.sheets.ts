import { IMPORT_REQUIRED_FIELDS, IMPORT_SHEET_FIELDS, type BookImportSheetView, type ImportSheetField, type ImportSheetKind, type ImportSheetMapping } from '@books/shared';
import { Decimal } from 'decimal.js';
import ExcelJS from 'exceljs';
import { readFile } from 'node:fs/promises';

import { emptyBooks, type SourceBooks, type SourceEntry } from './imports.books.types.js';
import { squash, standardGroupOf, standardVoucherTypeOf } from './imports.standard.js';
import { parseAmount, parseDate, parseQuantity, parseRate } from './imports.values.js';

/**
 * Reads books from .xlsx or .csv, whichever software wrote them. BUSY and Miracle let each user design their own export,
 * so there is no fixed layout: column titles are recognised by the words below and the person can correct any of them.
 */
export interface SheetFile {
  name: string;
  path: string;
  extension: 'xlsx' | 'csv';
}
export interface RawSheet {
  id: string;
  fileName: string;
  sheetName: string;
  rows: string[][];
}

const MAX_ROWS = 300_000;
const HEADER_SCAN = 30;

export class SheetInvalidError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'SheetInvalidError';
  }
}

const WORDS: Record<ImportSheetField, string[]> = {
  name: ['name', 'account name', 'ledger name', 'party name', 'item name', 'stock item', 'product name', 'particulars', 'account', 'ledger', 'item', 'product'],
  group: ['group', 'parent group', 'under', 'account group', 'group name', 'ledger group', 'parent'],
  mainGroup: ['main group', 'primary group', 'head', 'main head'],
  opening: ['opening balance', 'opening', 'op balance', 'op bal', 'opening bal', 'balance', 'closing balance'],
  openingSide: ['dr/cr', 'dr cr', 'side', 'type dr/cr', 'opening dr/cr', 'd/c'],
  openingDebit: ['debit', 'opening debit', 'dr', 'debit balance', 'debit amount', 'opening dr', 'opening balance dr', 'op bal dr'],
  openingCredit: ['credit', 'opening credit', 'cr', 'credit balance', 'credit amount', 'opening cr', 'opening balance cr', 'op bal cr'],
  gstin: ['gstin', 'gst no', 'gst number', 'gstin/uin', 'gstin no', 'gst in', 'gstin number', 'customer gstin', 'customer gst no', 'buyer gstin', 'party gstin', 'supplier gstin', 'supplier gst no', 'vendor gstin', 'gstin of supplier', 'gstin of recipient', 'gstin/uin of recipient', 'gstin/uin of supplier'],
  state: ['state', 'state name', 'place of supply', 'pos', 'customer state', 'supplier state', 'party state', 'state code', 'state of supply', 'delivery state', 'ship to state', 'customer delivery state', 'supplier state name'],
  pan: ['pan', 'pan no', 'pan number', 'it pan'],
  phone: ['phone', 'mobile', 'mobile no', 'phone no', 'contact no', 'contact number', 'phone number', 'mobile number'],
  email: ['email', 'e-mail', 'email id', 'mail id'],
  address: ['address', 'address 1', 'address1', 'billing address'],
  city: ['city', 'station', 'town'],
  pincode: ['pincode', 'pin code', 'pin', 'postal code'],
  creditDays: ['credit days', 'credit period', 'due days'],
  accountNumber: ['account number', 'bank account number', 'bank account no', 'a/c no', 'account no', 'bank a/c no'],
  ifsc: ['ifsc', 'ifsc code'],
  unit: ['unit', 'uom', 'units', 'main unit', 'base unit', 'uqc', 'per'],
  hsn: ['hsn', 'hsn code', 'hsn/sac', 'hsn/sac code', 'hsn sac', 'sac', 'sac code', 'hsn no', 'hsn/sac no'],
  gstRate: ['gst rate', 'gst %', 'gst rate %', 'tax rate', 'gst', 'tax %', 'rate of tax', 'gst percentage', 'tax rate %', 'tax percentage', 'igst %', 'igst rate', 'tax category', 'rate %', 'igst'],
  openingQty: ['opening quantity', 'opening qty', 'op qty', 'opening stock', 'op stock', 'op stock qty', 'quantity', 'qty'],
  openingRate: ['opening rate', 'op rate', 'opening price', 'rate'],
  openingValue: ['opening value', 'op value', 'opening amount', 'op stock value', 'opening stock value', 'value', 'amount'],
  saleRate: ['sale price', 'sales price', 'sale rate', 'selling price', 'sales rate'],
  purchaseRate: ['purchase price', 'purchase rate', 'cost price', 'buying price'],
  date: ['date', 'voucher date', 'vch date', 'entry date', 'bill date', 'invoice date', 'inv date', 'purchase date', 'sale date', 'sales date', 'supplier invoice date', 'document date', 'order date'],
  type: ['type', 'voucher type', 'vch type', 'vch/bill type', 'entry type'],
  number: ['number', 'voucher no', 'vch no', 'voucher number', 'vch/bill no', 'vch bill no', 'bill no', 'entry no', 'invoice no', 'invoice number', 'bill number', 'inv no', 'invoice', 'supplier invoice no', 'supplier invoice number', 'supplier bill no', 'document no', 'document number'],
  account: ['account', 'account name', 'ledger', 'ledger name', 'particulars', 'party name', 'name'],
  debit: ['debit', 'debit amount', 'dr', 'debit (rs)', 'dr amount', 'debit rs'],
  credit: ['credit', 'credit amount', 'cr', 'credit (rs)', 'cr amount', 'credit rs'],
  amount: ['amount', 'amt', 'value'],
  side: ['dr/cr', 'dr cr', 'side', 'd/c'],
  narration: ['narration', 'short narration', 'long narration', 'remarks', 'description', 'notes'],
  reference: ['reference', 'ref no', 'reference no', 'cheque no', 'supplier invoice no', 'po no', 'po number', 'purchase order no', 'order no', 'customer po'],
  // sales and purchases
  party: ['party', 'party name', 'customer', 'customer name', 'supplier', 'supplier name', 'buyer', 'buyer name', 'vendor', 'vendor name', 'client', 'client name', 'name of customer', 'name of supplier', 'name of recipient', 'receiver name', 'recipient name', 'trade/legal name', 'bill to', 'sold to', 'name'],
  item: ['item', 'item name', 'product', 'product name', 'item/service', 'product/service', 'goods', 'description of goods', 'name of item', 'stock item', 'item description', 'particulars', 'service', 'sku', 'product title'],
  description: ['description', 'details', 'item details', 'product description', 'line description'],
  quantity: ['quantity', 'qty', 'nos', 'item quantity', 'total quantity', 'billed qty', 'billed quantity'],
  rate: ['rate', 'price', 'unit price', 'unit rate', 'rate per unit', 'price per unit', 'item rate', 'basic rate', 'selling price'],
  discountPercent: ['discount %', 'disc %', 'discount percent', 'discount percentage', 'disc percent'],
  discount: ['discount', 'discount amount', 'disc', 'disc amount', 'trade discount'],
  taxable: ['taxable value', 'taxable amount', 'taxable', 'total taxable value', 'assessable value', 'value before tax', 'amount before tax', 'basic amount', 'sub total', 'net value', 'amount', 'value'],
  igst: ['igst', 'igst amount', 'igst amt', 'integrated tax', 'integrated tax amount', 'integrated tax paid'],
  cgst: ['cgst', 'cgst amount', 'cgst amt', 'central tax', 'central tax amount', 'central tax paid'],
  sgst: ['sgst', 'sgst amount', 'sgst amt', 'sgst/utgst', 'sgst/utgst amount', 'utgst', 'utgst amount', 'state/ut tax', 'state/ut tax amount', 'state/ut tax paid', 'state tax'],
  cess: ['cess', 'cess amount', 'cess amt', 'gst cess', 'compensation cess', 'cess paid'],
  lineTotal: ['line total', 'total', 'total amount', 'item total', 'amount with tax', 'amount including tax', 'net amount', 'total value', 'total price'],
  documentTotal: ['invoice value', 'invoice total', 'bill total', 'bill amount', 'invoice amount', 'bill value', 'total invoice value', 'grand total', 'note value', 'document total'],
  dueDate: ['due date', 'payment due date', 'due on'],
  notes: ['notes', 'remarks', 'remark', 'narration', 'comments', 'memo'],
  reverseCharge: ['reverse charge', 'rcm', 'reverse charge applicable', 'under reverse charge', 'reverse charge y/n'],
  // online shops
  kind: ['transaction type', 'type', 'event sub type', 'event type', 'document type', 'sale or return', 'order type', 'status'],
  noteDate: ['credit note date', 'return date', 'cancel return date', 'refund date', 'note date'],
  noteNumber: ['credit note no', 'credit note number', 'note number', 'note no', 'refund invoice no'],
  orderId: ['order id', 'order no', 'order number', 'sub order no', 'suborder no', 'sub order num', 'order item id', 'shipment id'],
};
/** `GST %` and `GST` are different columns, so the sign counts as a word. */
const title = (s: string): string => squash(s.replace(/%/g, ' percent '));
const WORD_RANK = new Map(Object.entries(WORDS).map(([field, words]) => [field, new Map(words.map((w, i) => [title(w), i] as const).reverse())]));

// ---------------------------------------------------------------- raw cells

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  if (typeof value === 'number') return new Decimal(value).toDecimalPlaces(6).toFixed();
  if (typeof value === 'object') {
    if ('result' in value) return cellText(value.result as ExcelJS.CellValue);
    if ('richText' in value) return value.richText.map((r) => r.text).join('');
    if ('text' in value) return cellText(value.text as ExcelJS.CellValue);
    return '';
  }
  return String(value);
}

/** RFC 4180 with quoted fields; the delimiter is whichever of comma, semicolon or tab the first line uses most. */
export function parseCsv(input: string): string[][] {
  const textIn = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const first = textIn.slice(0, Math.max(0, textIn.search(/\r?\n/)) || textIn.length);
  const delimiter = [',', ';', '\t'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < textIn.length; i += 1) {
    const c = textIn[i]!;
    if (quoted) {
      if (c === '"' && textIn[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && textIn[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length > 0) rows.push([...row, cell]);
  return rows;
}

export async function loadSheets(files: SheetFile[]): Promise<RawSheet[]> {
  const out: RawSheet[] = [];
  let total = 0;
  for (const [index, file] of files.entries()) {
    if (file.extension === 'csv') {
      const rows = parseCsv(await readFile(file.path, 'utf8'));
      total += rows.length;
      out.push({ id: `${index + 1}:csv`, fileName: file.name, sheetName: '', rows });
    } else {
      const book = new ExcelJS.Workbook();
      try {
        await book.xlsx.readFile(file.path);
      } catch (error) {
        throw new SheetInvalidError(error instanceof Error ? error.message : 'unreadable workbook');
      }
      for (const sheet of book.worksheets) {
        const rows: string[][] = [];
        sheet.eachRow({ includeEmpty: true }, (r) => {
          const cells: string[] = [];
          r.eachCell({ includeEmpty: true }, (cell, col) => {
            // A merged cell repeats its first cell's value: kept once.
            cells[col - 1] = cell.isMerged && cell.master.address !== cell.address ? '' : cellText(cell.value).trim();
          });
          rows.push(Array.from(cells, (v) => v ?? ''));
        });
        total += rows.length;
        out.push({ id: `${index + 1}:${sheet.name}`, fileName: file.name, sheetName: sheet.name, rows });
      }
    }
    if (total > MAX_ROWS) throw new SheetInvalidError(`more than ${MAX_ROWS} rows`);
  }
  return out;
}

// ---------------------------------------------------------------- recognising columns

/** A purchase list may carry both the entry's own number and the supplier's: the supplier's is the bill number. */
const SUPPLIER_NUMBER = /^\s*(supplier|vendor|party)('s)? (invoice|bill|inv)\.? ?(no|number|num)\b/i;

function matchColumns(header: string[], kind: ImportSheetKind): Record<string, number> {
  const cells = header.map(title);
  const candidates: Array<{ field: string; col: number; rank: number }> = [];
  for (const field of IMPORT_SHEET_FIELDS[kind]) {
    cells.forEach((c, col) => {
      const rank = c === '' ? undefined : kind === 'purchases' && field === 'number' && SUPPLIER_NUMBER.test(header[col]!) ? -1 : WORD_RANK.get(field)!.get(c);
      if (rank !== undefined) candidates.push({ field, col, rank });
    });
  }
  candidates.sort((a, b) => a.rank - b.rank || a.col - b.col);
  const columns: Record<string, number> = {};
  const used = new Set<number>();
  for (const c of candidates) {
    if (columns[c.field] !== undefined || used.has(c.col)) continue;
    columns[c.field] = c.col;
    used.add(c.col);
  }
  return columns;
}

export function missingFields(kind: ImportSheetKind, columns: Record<string, number>): string[] {
  const missing = IMPORT_REQUIRED_FIELDS[kind].filter((f) => columns[f] === undefined);
  if (kind === 'entries' && columns['amount'] === undefined) {
    for (const f of ['debit', 'credit']) if (columns[f] === undefined) missing.push(f);
  }
  return missing;
}

/** What the titles, the sheet and the file are called says which side of the business a sheet is about. */
const SIDE_WORDS = { sales: /sales?\b|outward|customer|buyer|client|recipient|sold to|bill to/i, purchases: /purchase|inward|supplier|vendor|\bbills?\b/i } as const;
function sideScore(sheet: RawSheet, header: string[], kind: ImportSheetKind): number {
  if (kind !== 'sales' && kind !== 'purchases') return 0;
  const named = SIDE_WORDS[kind].test(sheet.sheetName) ? 4 : SIDE_WORDS[kind].test(sheet.fileName) ? 3 : 0;
  return named + (SIDE_WORDS[kind].test(header.join(' | ')) ? 2 : 0) + (kind === 'sales' ? 0.5 : 0);
}

function guess(sheet: RawSheet, kinds: readonly ImportSheetKind[]): ImportSheetMapping {
  let best: { kind: ImportSheetKind; headerRow: number; columns: Record<string, number>; score: number } | null = null;
  sheet.rows.slice(0, HEADER_SCAN).forEach((row, i) => {
    for (const kind of kinds) {
      if (kind === 'skip') continue;
      const columns = matchColumns(row, kind);
      const found = Object.keys(columns).length;
      if (found < 2) continue;
      // An item list and an account list both have a name: units, HSN or stock say which one it is.
      if (kind === 'items' && !['unit', 'hsn', 'openingQty'].some((f) => columns[f] !== undefined)) continue;
      const score = found - missingFields(kind, columns).length * 3 + sideScore(sheet, row, kind);
      if (!best || score > best.score) best = { kind, headerRow: i + 1, columns, score };
    }
  });
  const b = best as { kind: ImportSheetKind; headerRow: number; columns: Record<string, number>; score: number } | null;
  return b && b.score > 0 ? { sheet: sheet.id, kind: b.kind, headerRow: b.headerRow, columns: b.columns } : { sheet: sheet.id, kind: 'skip', headerRow: 1, columns: {} };
}

// ---------------------------------------------------------------- reading rows

const orNull = (s: string): string | null => (s.trim() === '' ? null : s.trim());

function readAccounts(rows: string[][], at: (row: string[], field: string) => string, columns: Record<string, number>, books: SourceBooks): void {
  for (const row of rows) {
    const name = at(row, 'name');
    if (name === '' || /^(grand )?total\b/i.test(name)) continue;
    let opening: string | null = '0.00';
    if (columns['openingDebit'] !== undefined || columns['openingCredit'] !== undefined) {
      const d = parseAmount(at(row, 'openingDebit'));
      const c = parseAmount(at(row, 'openingCredit'));
      opening = d && c ? d.abs().minus(c.abs()).toFixed(2) : null;
    } else {
      const raw = at(row, 'opening');
      const side = at(row, 'openingSide').toLowerCase();
      const value = parseAmount(raw);
      if (value === null) opening = null;
      else if (/^c/.test(side)) opening = value.abs().negated().toFixed(2);
      else if (/^d/.test(side)) opening = value.abs().toFixed(2);
      else opening = value.toFixed(2);
    }
    const [group, mainGroup] = [orNull(at(row, 'group')), orNull(at(row, 'mainGroup'))];
    if (group && mainGroup && squash(group) !== squash(mainGroup) && !standardGroupOf(group) && !books.groups.some((g) => squash(g.name) === squash(group))) {
      books.groups.push({ name: group, parent: mainGroup, standardName: null, nature: null });
    }
    const accountNumber = orNull(at(row, 'accountNumber'));
    const ifsc = orNull(at(row, 'ifsc'));
    const address = orNull(at(row, 'address'));
    const days = /^\d+/.exec(at(row, 'creditDays'))?.[0];
    books.accounts.push({
      name,
      group,
      opening,
      gstin: orNull(at(row, 'gstin')),
      state: orNull(at(row, 'state')),
      pan: orNull(at(row, 'pan')),
      phone: orNull(at(row, 'phone')),
      email: orNull(at(row, 'email')),
      address: address ? [address] : [],
      city: orNull(at(row, 'city')),
      pincode: orNull(at(row, 'pincode')),
      creditDays: days === undefined ? null : Number(days),
      bank: accountNumber && ifsc ? { accountNumber, ifsc, bankName: null } : null,
    });
  }
}

function readItems(rows: string[][], at: (row: string[], field: string) => string, books: SourceBooks): void {
  for (const row of rows) {
    const name = at(row, 'name');
    if (name === '' || /^(grand )?total\b/i.test(name)) continue;
    const quantity = parseQuantity(at(row, 'openingQty'));
    const value = parseAmount(at(row, 'openingValue'));
    const rate = parseRate(at(row, 'openingRate'));
    const worth = value && !value.isZero() ? value : quantity && rate ? quantity.times(rate) : new Decimal(0);
    const price = (field: string): string | null => {
      const p = parseRate(at(row, field));
      return p && p.gt(0) ? p.toString() : null;
    };
    books.items.push({
      name,
      unit: orNull(at(row, 'unit')),
      isService: false,
      hsn: orNull(at(row, 'hsn')),
      gstRate: /(\d+(?:\.\d+)?)/.exec(at(row, 'gstRate'))?.[1] ?? null,
      openingQty: quantity?.toString() ?? 'unreadable',
      openingValue: worth.toFixed(2),
      saleRate: price('saleRate'),
      purchaseRate: price('purchaseRate'),
    });
  }
}

/** One row per account. A new entry starts when the date, type or number changes, or, with no number, when the last one balances. */
function readEntries(rows: string[][], at: (row: string[], field: string) => string, books: SourceBooks): void {
  let current: SourceEntry | null = null;
  let key = '';
  let sum = new Decimal(0);
  for (const row of rows) {
    const account = at(row, 'account');
    const [rawDate, typeName, number] = [at(row, 'date'), at(row, 'type'), at(row, 'number')];
    if (account === '' || /^(grand )?total\b/i.test(account)) {
      // A narration printed on its own line under the entry.
      const extra = orNull(at(row, 'narration'));
      if (current && extra && !current.narration) current.narration = extra;
      continue;
    }
    let amount: Decimal | null;
    const [rawDebit, rawCredit] = [at(row, 'debit'), at(row, 'credit')];
    if (rawDebit !== '' || rawCredit !== '') {
      const d = parseAmount(rawDebit);
      const c = parseAmount(rawCredit);
      amount = d && c ? d.minus(c.abs()) : null;
    } else {
      amount = parseAmount(at(row, 'amount'));
      const side = at(row, 'side').toLowerCase();
      if (amount && /^c/.test(side)) amount = amount.abs().negated();
      else if (amount && /^d/.test(side)) amount = amount.abs();
    }
    const nextKey = `${rawDate}|${squash(typeName)}|${number}`;
    const blank = rawDate === '' && typeName === '' && number === '';
    const balanced = current !== null && current.lines.length >= 2 && sum.isZero();
    if (current === null || (!blank && (nextKey !== key || (number === '' && balanced)))) {
      current = {
        sourceKey: null,
        typeName: typeName || 'Journal',
        type: standardVoucherTypeOf(typeName || 'Journal'),
        date: parseDate(rawDate),
        number: orNull(number),
        reference: orNull(at(row, 'reference')),
        referenceDate: null,
        narration: orNull(at(row, 'narration')),
        lines: [],
        stock: [],
      };
      books.entries.push(current);
      key = nextKey;
      sum = new Decimal(0);
    }
    if (amount?.isZero()) continue;
    current.lines.push({ account, amount: amount?.toFixed(2) ?? null });
    sum = sum.plus(amount ?? 0);
  }
}

export interface MappedSheet {
  view: BookImportSheetView;
  /** Rows under the titles. */
  body: string[][];
  at: (row: string[], field: string) => string;
}

/** Each sheet with something in it, its columns recognised or as the person chose them. */
export async function mapSheets(files: SheetFile[], chosen: ImportSheetMapping[], kinds: readonly ImportSheetKind[]): Promise<MappedSheet[]> {
  const out: MappedSheet[] = [];
  for (const sheet of await loadSheets(files)) {
    if (!sheet.rows.some((r) => r.some((c) => c !== ''))) continue;
    const answer = chosen.find((m) => m.sheet === sheet.id);
    const mapping = answer && kinds.includes(answer.kind) ? answer : guess(sheet, kinds);
    const allowed = new Set<string>(IMPORT_SHEET_FIELDS[mapping.kind]);
    // No columns chosen (the person changed what the sheet holds, or its title row): recognise them again.
    const wanted = Object.keys(mapping.columns).length > 0 ? mapping.columns : matchColumns(sheet.rows[mapping.headerRow - 1] ?? [], mapping.kind);
    const columns = Object.fromEntries(Object.entries(wanted).filter(([f]) => allowed.has(f)));
    const body = sheet.rows.slice(mapping.headerRow);
    const missing = missingFields(mapping.kind, columns);
    out.push({
      view: {
        sheet: sheet.id,
        fileName: sheet.fileName,
        sheetName: sheet.sheetName,
        kind: mapping.kind,
        headerRow: mapping.headerRow,
        columns,
        headers: (sheet.rows[mapping.headerRow - 1] ?? []).slice(0, 60),
        sample: body.slice(0, 4).map((r) => r.slice(0, 60).map((c) => c.slice(0, 80))),
        rowCount: body.filter((r) => r.some((c) => c !== '')).length,
        missing,
      },
      body,
      at: (row, field) => (columns[field] === undefined ? '' : (row[columns[field]] ?? '').trim()),
    });
  }
  return out;
}

export async function readSheetFiles(files: SheetFile[], chosen: ImportSheetMapping[]): Promise<{ books: SourceBooks; sheets: BookImportSheetView[] }> {
  const books = emptyBooks();
  const mapped = await mapSheets(files, chosen, ['entries', 'items', 'accounts', 'skip']);
  for (const { view, body, at } of mapped) {
    if (view.kind === 'skip' || view.missing.length > 0) continue;
    if (view.kind === 'accounts') readAccounts(body, at, view.columns, books);
    else if (view.kind === 'items') readItems(body, at, books);
    else readEntries(body, at, books);
  }
  return { books, sheets: mapped.map((m) => m.view) };
}
