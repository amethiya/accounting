import type { BookImportSheetView, ImportSheetKind, ImportSheetMapping, ShopPlatform } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { Cell } from './imports.documents.sheets.js';
import { mapSheets, loadSheets, type RawSheet, type SheetFile } from './imports.sheets.js';
import { squash } from './imports.standard.js';
import { parseAmount, parseDate, parseQuantity } from './imports.values.js';

/**
 * K15: reads the monthly sales files of online shops. Column titles follow what each shop publishes: Amazon's tax report
 * (MTR, business and consumer), Flipkart's sales report, Meesho's three GST files. Any other file is read by matching its
 * columns, as an old-books sheet is. Nothing is judged here except what kind of row each one is.
 */
export interface ShopRow {
  /** `auto`: the file does not say; a negative amount means goods came back. `taken_back`: a return that was called off. */
  kind: 'sale' | 'return' | 'taken_back' | 'cancelled' | 'auto';
  date: string | 'unreadable' | null;
  number: string | null;
  /** The invoice a return is about. */
  originalNumber: string | null;
  originalDate: string | null;
  orderRef: string | null;
  buyer: string | null;
  buyerGstin: string | null;
  /** Where the goods went, best guess first. */
  states: string[];
  item: string | null;
  hsn: string | null;
  quantity: Cell;
  taxable: Cell;
  /** Percent. */
  rate: Cell;
  igst: Cell;
  cgst: Cell;
  sgst: Cell;
  cess: Cell;
  /** Tax without saying which kind. */
  tax: Cell;
  total: Cell;
  sellerGstin: string | null;
  tcs: Decimal;
}

export interface ShopRead {
  recognised: ShopPlatform | null;
  rows: ShopRow[];
  sheets: BookImportSheetView[];
  gstinFound: string | null;
  /** Files of two shops together. */
  mixed: boolean;
  /** Only the file that goes with the sales file, not the sales file itself. */
  incomplete: boolean;
  cashBack: boolean;
  notSales: number;
}

const ZERO = new Decimal(0);
const text = (s: string): string | null => (s === '' || s === '-' || /^(n\.?a\.?|nil|null|none)$/i.test(s) ? null : s);
const cell = (raw: string, parse: (s: string) => Decimal | null): Cell => (raw === '' || raw === '-' || /^n\.?a\.?$/i.test(raw) ? null : (parse(raw) ?? 'unreadable'));
/** More than two decimals are kept until the document is added up. */
function exact(raw: string): Decimal | null {
  const s = raw.replace(/[₹,\s]/g, '');
  return /^[+-]?(\d+(\.\d*)?|\.\d+)(e-?\d+)?$/i.test(s) ? new Decimal(s) : parseAmount(raw);
}
const day = (raw: string): ShopRow['date'] => (raw === '' ? null : (parseDate(raw) ?? 'unreadable'));
const add = (...cells: Cell[]): Cell => {
  if (cells.includes('unreadable')) return 'unreadable';
  const known = cells.filter((c): c is Decimal => c !== null && c !== 'unreadable');
  return known.length === 0 ? null : known.reduce((a, b) => a.plus(b), ZERO);
};
const known = (c: Cell): Decimal => (c === null || c === 'unreadable' ? ZERO : c);

type Report = 'amazon' | 'flipkart' | 'flipkart_cashback' | 'meesho_sales' | 'meesho_returns' | 'meesho_invoices';
/** Titles that together are found in one report only. A title may go on after the words given. */
const SIGNS: Record<Report, string[]> = {
  amazon: ['invoice number', 'transaction type', 'shipment item id', 'tax exclusive gross'],
  flipkart: ['order item id', 'event sub type', 'buyer invoice id', 'taxable value'],
  flipkart_cashback: ['order item id', 'document sub type', 'credit note id'],
  meesho_returns: ['sub_order_num', 'cancel_return_date', 'end_customer_state_new'],
  meesho_sales: ['sub_order_num', 'end_customer_state_new', 'hsn_code'],
  meesho_invoices: ['suborder no.', 'invoice no.'],
};
const PLATFORM: Record<Report, Exclude<ShopPlatform, 'other'>> = { amazon: 'amazon', flipkart: 'flipkart', flipkart_cashback: 'flipkart', meesho_sales: 'meesho', meesho_returns: 'meesho', meesho_invoices: 'meesho' };
const REPORTS = Object.keys(SIGNS) as Report[];

interface KnownSheet {
  sheet: RawSheet;
  report: Report;
  headerRow: number;
  /** The first column whose title is one of these words, else the first that begins with one. */
  at: (row: string[], ...titles: string[]) => string;
}

function recognise(sheet: RawSheet): KnownSheet | null {
  for (const [i, row] of sheet.rows.slice(0, 20).entries()) {
    const titles = row.map(squash);
    const find = (name: string): number => {
      const wanted = squash(name);
      const same = titles.indexOf(wanted);
      return same >= 0 ? same : titles.findIndex((t) => t.startsWith(wanted));
    };
    const report = REPORTS.find((r) => SIGNS[r].every((t) => find(t) >= 0));
    if (!report) continue;
    const cache = new Map<string, number>();
    const at: KnownSheet['at'] = (cells, ...names) => {
      for (const name of names) {
        if (!cache.has(name)) cache.set(name, find(name));
        const col = cache.get(name)!;
        if (col >= 0) return (cells[col] ?? '').trim();
      }
      return '';
    };
    const returns = report === 'meesho_sales' && /return/i.test(`${sheet.fileName} ${sheet.sheetName}`);
    return { sheet, report: returns ? 'meesho_returns' : report, headerRow: i + 1, at };
  }
  return null;
}

// ------------------------------------------------------------------ Amazon

/** One row per item. Refunds are negative and carry the invoice they are about. */
function readAmazon(k: KnownSheet, rows: string[][]): { rows: ShopRow[]; notSales: number } {
  const out: ShopRow[] = [];
  let notSales = 0;
  /** A refund with no credit note date belongs to the month of the file, not to the month of the sale. */
  const lastSale = rows.filter((r) => /^shipment$/i.test(k.at(r, 'transaction type'))).map((r) => parseDate(k.at(r, 'invoice date'))).filter((d): d is string => d !== null).sort().at(-1);
  for (const r of rows) {
    const at = (...t: string[]): string => k.at(r, ...t);
    const type = at('transaction type').toLowerCase();
    const kind = type === 'shipment' ? 'sale' : type === 'refund' ? 'return' : type === 'cancel' ? 'cancelled' : null;
    if (!kind) {
      if (type !== '') notSales += 1;
      continue;
    }
    const money = (...t: string[]): Cell => cell(at(...t), exact);
    const invoiceDate = day(at('invoice date'));
    let date = invoiceDate;
    if (kind === 'return') {
      date = day(at('credit note date'));
      if (date === null) date = lastSale && typeof invoiceDate === 'string' && invoiceDate !== 'unreadable' && invoiceDate < `${lastSale.slice(0, 7)}-01` ? lastSale : invoiceDate;
    }
    const invoice = text(at('invoice number'));
    const rate = add(money('cgst rate'), money('sgst rate'), money('utgst rate'), money('igst rate'));
    out.push({
      kind,
      date,
      number: kind === 'return' ? text(at('credit note no')) : invoice,
      originalNumber: kind === 'return' ? invoice : null,
      originalDate: kind === 'return' && invoiceDate !== 'unreadable' ? invoiceDate : null,
      orderRef: text(at('order id')) ?? text(at('shipment id')),
      buyer: text(at('buyer name')),
      buyerGstin: text(at('customer bill to gstid', 'customer ship to gstid')) ?? text(at('customer ship to gstid')),
      states: [at('ship to state'), at('bill to state')].filter((s) => text(s) !== null),
      item: text(at('item description')) ?? text(at('sku')),
      hsn: text(at('hsn/sac', 'hsn')),
      quantity: cell(at('quantity'), parseQuantity),
      taxable: money('tax exclusive gross'),
      rate: rate instanceof Decimal && rate.lte(1) ? rate.times(100) : rate,
      igst: money('igst tax'),
      cgst: money('cgst tax'),
      sgst: add(money('sgst tax'), money('utgst tax')),
      cess: money('compensatory cess tax'),
      tax: money('total tax amount'),
      total: money('invoice amount'),
      sellerGstin: text(at('seller gstin')),
      tcs: [money('tcs cgst amount'), money('tcs sgst amount'), money('tcs utgst amount'), money('tcs igst amount')].reduce<Decimal>((a, c) => a.plus(known(c)), ZERO),
    });
  }
  return { rows: out, notSales };
}

// ---------------------------------------------------------------- Flipkart

/** One row per event of an order item: sold, returned, cancelled, or a return called off. */
function readFlipkart(k: KnownSheet, rows: string[][]): { rows: ShopRow[]; notSales: number } {
  const out: ShopRow[] = [];
  let notSales = 0;
  for (const r of rows) {
    const at = (...t: string[]): string => k.at(r, ...t);
    const event = squash(at('event sub type'));
    const kind = event === 'sale' ? 'sale' : event === 'return' || event === 'cancellation' ? 'return' : event === 'returncancellation' ? 'taken_back' : null;
    if (!kind) {
      if (event !== '') notSales += 1;
      continue;
    }
    const money = (...t: string[]): Cell => cell(at(...t), exact);
    out.push({
      kind,
      date: day(at('buyer invoice date')) ?? day(at('order date')),
      number: text(at('buyer invoice id')),
      originalNumber: null,
      originalDate: null,
      orderRef: text(at('order item id').replace(/^['"]+|['"]+$/g, '').replace(/^OI:/i, '')),
      buyer: text(at('beneficiary name')),
      buyerGstin: text(at('business gst number')),
      states: [at("customer's delivery state"), at("customer's billing state")].filter((s) => text(s) !== null),
      item: text(at('product title/description').replace(/^['"]+|['"]+$/g, '')) ?? text(at('sku')),
      hsn: text(at('hsn code')),
      quantity: cell(at('item quantity'), parseQuantity),
      taxable: money('taxable value'),
      rate: add(money('igst rate'), money('cgst rate'), money('sgst rate')),
      igst: money('igst amount'),
      cgst: money('cgst amount'),
      sgst: money('sgst amount'),
      cess: money('luxury cess amount', 'cess amount'),
      tax: null,
      total: money('final invoice amount', 'buyer invoice amount'),
      sellerGstin: text(at('seller gstin')),
      tcs: known(money('total tcs deducted')),
    });
  }
  return { rows: out, notSales };
}

// ------------------------------------------------------------------ Meesho

/**
 * Sales and returns are two files without invoice numbers; a third file gives the numbers by sub-order. The dates are the
 * order's, which may be in the month before, while the file is about one month: such a sale counts on that month's first day.
 */
function readMeesho(k: KnownSheet, rows: string[][], numbers: Map<string, { number: string; item: string | null }>): ShopRow[] {
  const returned = k.report === 'meesho_returns';
  const out: ShopRow[] = [];
  for (const r of rows) {
    const at = (...t: string[]): string => k.at(r, ...t);
    const order = text(at('sub_order_num'));
    if (order === null) continue;
    const money = (...t: string[]): Cell => cell(at(...t), exact);
    const taxable = money('total_taxable_sale_value', 'tcs_taxable_amount');
    // A negative row in the sales file is a sale taken back.
    const back = returned || (taxable instanceof Decimal && taxable.isNegative());
    const info = numbers.get(`${back ? 'return' : 'sale'}|${order}`);
    let date = day(at(...(returned ? ['cancel_return_date', 'order_date'] : ['order_date'])));
    const month = Number(at('month_number'));
    if (date !== null && date !== 'unreadable' && month >= 1 && month <= 12) {
      const [y, m] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))];
      const start = `${m <= month ? y : y + 1}-${String(month).padStart(2, '0')}-01`;
      if (date < start) date = start;
    }
    out.push({
      kind: back ? 'return' : 'sale',
      date,
      number: info?.number ?? null,
      originalNumber: null,
      originalDate: null,
      orderRef: order,
      buyer: null,
      buyerGstin: null,
      states: [at('end_customer_state_new')].filter((s) => text(s) !== null),
      item: info?.item ?? null,
      hsn: text(at('hsn_code')),
      quantity: cell(at('quantity'), parseQuantity),
      taxable,
      rate: money('gst_rate'),
      igst: null,
      cgst: null,
      sgst: null,
      cess: null,
      tax: money('tax_amount'),
      total: money('total_invoice_value'),
      sellerGstin: text(at('gstin')),
      tcs: ZERO,
    });
  }
  return out;
}

function meeshoNumbers(k: KnownSheet, rows: string[][]): Map<string, { number: string; item: string | null }> {
  const out = new Map<string, { number: string; item: string | null }>();
  for (const r of rows) {
    const order = text(k.at(r, 'suborder no.'));
    const number = text(k.at(r, 'invoice no.'));
    if (order && number) out.set(`${/credit|return/i.test(k.at(r, 'type')) ? 'return' : 'sale'}|${order}`, { number, item: text(k.at(r, 'product description')) });
  }
  return out;
}

// --------------------------------------------------------------- any other shop

function readMatched(body: string[][], at: (row: string[], field: string) => string): { rows: ShopRow[]; notSales: number } {
  const out: ShopRow[] = [];
  let notSales = 0;
  for (const r of body) {
    const get = (f: string): string => at(r, f);
    if ([get('date'), get('number'), get('party'), get('item'), get('state')].some((v) => /^(grand |sub ?)?totals?\b/i.test(v))) continue;
    if (get('date') === '' && get('number') === '' && get('taxable') === '') continue;
    const said = get('kind');
    const money = (f: string): Cell => cell(get(f), exact);
    const taxable = money('taxable');
    let kind: ShopRow['kind'] = 'auto';
    if (/return|refund|credit|\brto\b/i.test(said)) kind = 'return';
    else if (/cancel/i.test(said)) kind = known(taxable).isZero() ? 'cancelled' : 'return';
    else if (/replacement/i.test(said)) {
      notSales += 1;
      continue;
    }
    const rate = cell(get('gstRate'), (s) => exact(/[\d.]+/.exec(s)?.[0] ?? 'x'));
    const back = kind === 'return';
    const noteNumber = text(get('noteNumber'));
    const invoiceDate = day(get('date'));
    out.push({
      kind,
      date: back ? (day(get('noteDate')) ?? invoiceDate) : invoiceDate,
      number: back ? noteNumber : text(get('number')),
      originalNumber: back ? text(get('number')) : null,
      originalDate: back && invoiceDate !== 'unreadable' ? invoiceDate : null,
      orderRef: text(get('orderId')),
      buyer: text(get('party')),
      buyerGstin: text(get('gstin')),
      states: [get('state')].filter((s) => text(s) !== null),
      item: text(get('item')),
      hsn: text(get('hsn')),
      quantity: cell(get('quantity'), parseQuantity),
      taxable,
      rate: rate instanceof Decimal && rate.gt(0) && rate.lt(1) && !get('gstRate').includes('%') ? rate.times(100) : rate,
      igst: money('igst'),
      cgst: money('cgst'),
      sgst: money('sgst'),
      cess: money('cess'),
      tax: null,
      total: money('lineTotal'),
      sellerGstin: null,
      tcs: ZERO,
    });
  }
  return { rows: out, notSales };
}

// -------------------------------------------------------------------- main

const viewOf = (sheet: RawSheet, headerRow: number, kind: ImportSheetKind): BookImportSheetView => {
  const body = sheet.rows.slice(headerRow);
  return {
    sheet: sheet.id,
    fileName: sheet.fileName,
    sheetName: sheet.sheetName,
    kind,
    headerRow,
    columns: {},
    headers: (sheet.rows[headerRow - 1] ?? []).slice(0, 60),
    sample: body.slice(0, 4).map((r) => r.slice(0, 60).map((c) => c.slice(0, 80))),
    rowCount: body.filter((r) => r.some((c) => c !== '')).length,
    missing: [],
  };
};

export async function readShopFiles(files: SheetFile[], chosen: ImportSheetMapping[]): Promise<ShopRead> {
  const seen = new Set<string>();
  // The same file picked twice would count every sale twice.
  const all = (await loadSheets(files)).filter((s) => {
    if (!s.rows.some((r) => r.some((c) => c !== ''))) return false;
    const key = JSON.stringify(s.rows);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const found = all.map((s) => ({ sheet: s, known: recognise(s) }));
  const mine = found.map((f) => f.known).filter((k): k is KnownSheet => k !== null);
  const none = { gstinFound: null, mixed: false, incomplete: false, cashBack: false };

  if (mine.length === 0) {
    const mapped = await mapSheets(files, chosen, ['shop_sales', 'skip']);
    const kept = mapped.filter((m) => all.some((s) => s.id === m.view.sheet));
    const read = kept.filter((m) => m.view.kind === 'shop_sales' && m.view.missing.length === 0).map((m) => readMatched(m.body, m.at));
    return { recognised: null, rows: read.flatMap((r) => r.rows), sheets: kept.map((m) => m.view), notSales: read.reduce((n, r) => n + r.notSales, 0), ...none };
  }

  const platforms = new Set(mine.map((k) => PLATFORM[k.report]));
  const body = (k: KnownSheet): string[][] => k.sheet.rows.slice(k.headerRow).filter((r) => r.some((c) => c !== ''));
  const numbers = new Map(mine.filter((k) => k.report === 'meesho_invoices').flatMap((k) => [...meeshoNumbers(k, body(k))]));
  const rows: ShopRow[] = [];
  let notSales = 0;
  for (const k of mine) {
    if (k.report === 'amazon' || k.report === 'flipkart') {
      const read = k.report === 'amazon' ? readAmazon(k, body(k)) : readFlipkart(k, body(k));
      rows.push(...read.rows);
      notSales += read.notSales;
    } else if (k.report === 'meesho_sales' || k.report === 'meesho_returns') rows.push(...readMeesho(k, body(k), numbers));
  }
  const shopGstins = new Set(mine.filter((k) => k.report === 'meesho_sales' || k.report === 'meesho_returns').flatMap((k) => body(k).map((r) => k.at(r, 'eco_tcs_gstin').toUpperCase())).filter((g) => g !== ''));
  return {
    recognised: [...platforms][0]!,
    rows,
    sheets: found.map(({ sheet, known: k }) => (k ? viewOf(sheet, k.headerRow, k.report === 'flipkart_cashback' ? 'skip' : 'shop_sales') : viewOf(sheet, 1, 'skip'))),
    gstinFound: shopGstins.size === 1 ? [...shopGstins][0]! : null,
    mixed: platforms.size > 1,
    incomplete: !mine.some((k) => k.report === 'amazon' || k.report === 'flipkart' || k.report === 'meesho_sales' || k.report === 'meesho_returns'),
    cashBack: mine.some((k) => k.report === 'flipkart_cashback'),
    notSales,
  };
}
