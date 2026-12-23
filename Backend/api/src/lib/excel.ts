import ExcelJS from 'exceljs';

/**
 * Excel workbook writer for the party-ledger export (T-0404, M2-D17).
 *
 * WHY THIS FILE HOLDS THE ONLY MONEY-TO-NUMBER CONVERSION IN THE BACKEND
 * An .xlsx number cell is an IEEE-754 double; the format has no decimal type.
 * `toExcelNumber` is therefore the ONE place where a money string becomes a JS
 * number. It accepts only values of at most 15 significant digits
 * (`^-?\d{1,13}(\.\d{1,2})?$`), which convert to the nearest double and
 * round-trip to the identical 2-decimal string, so Excel shows and sums them
 * back to the exact paisa. Anything larger returns null and the writer emits a
 * TEXT cell with the exact decimal string instead: nothing is ever rounded.
 * Totals are computed by the caller with decimal.js and pass through here too.
 *
 * INDIAN FORMAT LIMITATION
 * Excel allows two conditions per number format, so a NEGATIVE value of a lakh
 * or more (only possible in "Bank balance" of an overdrawn account and in
 * "Party running net") shows Western grouping ("-150,000.00"). The value is
 * still exact; a text-cell workaround would stop the cells being numbers.
 *
 * No formulas are ever written: every total is a plain value computed in
 * decimal.js, and exceljs writes JS strings as string cells, so a narration
 * such as "=HYPERLINK(...)" stays text.
 */

/** 1,23,45,678.90 and 1,23,456.78 — lakh/crore grouping. */
export const INDIAN_MONEY_FORMAT = '[>=10000000]##\\,##\\,##\\,##0.00;[>=100000]##\\,##\\,##0.00;##,##0.00';

export const EXCEL_DATE_FORMAT = 'dd-mm-yyyy';

const EXACT_EXCEL_NUMBER = /^-?\d{1,13}(\.\d{1,2})?$/;

export function toExcelNumber(decimalString: string): number | null {
  if (!EXACT_EXCEL_NUMBER.test(decimalString)) return null;
  return Number(decimalString);
}

export const LEDGER_HEADERS = [
  'Party',
  'Masters party',
  'Date',
  'Narration',
  'Reference',
  'Bank account',
  'Statement file',
  'Side',
  'Money out (Dr)',
  'Money in (Cr)',
  'Bank balance',
  'Party running net (In − Out)',
] as const;

const COLUMN_WIDTHS = [28, 28, 12, 50, 18, 26, 28, 10, 18, 18, 18, 24];

export type LedgerRowKind = 'txn' | 'party_total' | 'party_purchase_total' | 'party_sales_total' | 'grand_total';

export interface LedgerRowModel {
  kind: LedgerRowKind;
  party: string;
  mastersParty: string;
  /** ISO `YYYY-MM-DD`, txn rows only. */
  date: string | null;
  narration: string;
  reference: string;
  bankAccount: string;
  statementFile: string;
  side: string;
  /** Decimal strings, or null for a blank cell. */
  moneyOut: string | null;
  moneyIn: string | null;
  bankBalance: string | null;
  net: string | null;
}

export interface SummaryRowModel {
  party: string;
  mastersParty: string;
  transactions: number;
  purchaseTotal: string;
  salesTotal: string;
  moneyOut: string;
  moneyIn: string;
  net: string;
  isGrandTotal: boolean;
}

export interface LedgerWorkbookModel {
  scope: 'party' | 'all';
  /** Lines above the table (company, party, filters, generated-at). */
  headerLines: string[];
  rows: LedgerRowModel[];
  summary: SummaryRowModel[];
}

/** Writes a money cell as a number cell in the Indian format, or a text cell when it is beyond exact range. */
function setMoney(cell: ExcelJS.Cell, value: string | null, state: { textFallback: boolean }): void {
  if (value === null) return;
  const asNumber = toExcelNumber(value);
  if (asNumber === null) {
    cell.value = value;
    state.textFallback = true;
    cell.alignment = { horizontal: 'right' };
    return;
  }
  cell.value = asNumber;
  cell.numFmt = INDIAN_MONEY_FORMAT;
}

function isoToUtcDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map((part) => Number.parseInt(part, 10)) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day));
}

const TEXT_AMOUNT_NOTE = "Some amounts exceed Excel's exact-number range and are shown as text.";

/** The header lines, then a reserved (initially empty) note row, then a blank row. */
function writeHeaderBlock(sheet: ExcelJS.Worksheet, lines: string[]): void {
  for (const line of lines) sheet.addRow([line]);
  sheet.addRow([]); // note row, filled in once the whole workbook is known
  sheet.addRow([]);
}

function styleRow(row: ExcelJS.Row, options: { bold: boolean; topBorder: boolean }): void {
  row.font = { bold: options.bold };
  if (options.topBorder) {
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.border = { top: { style: 'thin' } };
    });
  }
}

function writeLedgerSheet(sheet: ExcelJS.Worksheet, model: LedgerWorkbookModel, state: { textFallback: boolean }): void {
  writeHeaderBlock(sheet, model.headerLines);

  const headerRow = sheet.addRow([...LEDGER_HEADERS]);
  headerRow.font = { bold: true };
  const headerRowNumber = headerRow.number;

  for (const item of model.rows) {
    const row = sheet.addRow([]);
    row.getCell(1).value = item.party;
    if (item.mastersParty) row.getCell(2).value = item.mastersParty;
    if (item.date !== null) {
      row.getCell(3).value = isoToUtcDate(item.date);
      row.getCell(3).numFmt = EXCEL_DATE_FORMAT;
    }
    if (item.narration) row.getCell(4).value = item.narration;
    if (item.reference) row.getCell(5).value = item.reference;
    if (item.bankAccount) row.getCell(6).value = item.bankAccount;
    if (item.statementFile) row.getCell(7).value = item.statementFile;
    if (item.side) row.getCell(8).value = item.side;
    setMoney(row.getCell(9), item.moneyOut, state);
    setMoney(row.getCell(10), item.moneyIn, state);
    setMoney(row.getCell(11), item.bankBalance, state);
    setMoney(row.getCell(12), item.net, state);
    if (item.kind !== 'txn') styleRow(row, { bold: true, topBorder: item.kind === 'party_total' || item.kind === 'grand_total' });
  }

  sheet.columns.forEach((column, index) => {
    column.width = COLUMN_WIDTHS[index] ?? 16;
  });
  sheet.views = [{ state: 'frozen', ySplit: headerRowNumber }];
  sheet.autoFilter = { from: { row: headerRowNumber, column: 1 }, to: { row: headerRowNumber, column: LEDGER_HEADERS.length } };
}

const SUMMARY_HEADERS = ['Party', 'Masters party', 'Transactions', 'Purchase side total', 'Sales side total', 'Money out', 'Money in', 'Net'];

function writeSummarySheet(sheet: ExcelJS.Worksheet, model: LedgerWorkbookModel, state: { textFallback: boolean }): void {
  writeHeaderBlock(sheet, model.headerLines);
  const header = sheet.addRow(SUMMARY_HEADERS);
  header.font = { bold: true };
  for (const item of model.summary) {
    const row = sheet.addRow([]);
    row.getCell(1).value = item.party;
    if (item.mastersParty) row.getCell(2).value = item.mastersParty;
    row.getCell(3).value = item.transactions;
    setMoney(row.getCell(4), item.purchaseTotal, state);
    setMoney(row.getCell(5), item.salesTotal, state);
    setMoney(row.getCell(6), item.moneyOut, state);
    setMoney(row.getCell(7), item.moneyIn, state);
    setMoney(row.getCell(8), item.net, state);
    if (item.isGrandTotal) styleRow(row, { bold: true, topBorder: true });
  }
  [28, 28, 14, 20, 20, 18, 18, 18].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  sheet.views = [{ state: 'frozen', ySplit: header.number }];
}

/** No fill colours: bold and borders only, so a white-label partner's export stays brand-free. */
export async function buildLedgerWorkbook(model: LedgerWorkbookModel): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const state = { textFallback: false };

  if (model.scope === 'party') {
    writeLedgerSheet(workbook.addWorksheet('Ledger'), model, state);
    writeSummarySheet(workbook.addWorksheet('Summary'), model, state);
  } else {
    writeSummarySheet(workbook.addWorksheet('Summary'), model, state);
    writeLedgerSheet(workbook.addWorksheet('Transactions'), model, state);
  }
  // Every sheet carries the note if any cell fell back to text.
  if (state.textFallback) {
    for (const sheet of workbook.worksheets) {
      sheet.getRow(model.headerLines.length + 1).getCell(1).value = TEXT_AMOUNT_NOTE;
    }
  }

  const written = await workbook.xlsx.writeBuffer();
  return Buffer.from(written);
}

// ------------------------------------------------------------------ report workbook (T-1702 D4)

export type ReportSheetKind = 'text' | 'date' | 'money' | 'signed_money' | 'balance' | 'quantity' | 'count' | 'percent';

export interface ReportSheetModel {
  /** Rows 1-4: company name, report title, period/as-of and filters, generated-at. Already in the requester's language. */
  headerLines: string[];
  sheetName: string;
  /** Header of the second column a `balance` column is split into. */
  sideHeader: string;
  columns: { key: string; label: string; kind: ReportSheetKind; align?: 'left' | 'right' | 'center' }[];
  rows: {
    kind: 'data' | 'group' | 'subtotal' | 'total' | 'note';
    depth: number;
    /** Text, ISO date, decimal string or a balance; labels are already resolved. */
    cells: Record<string, string | { amount: string; side: string } | null>;
  }[];
  footnotes: string[];
  textAmountNote: string;
}

const EXACT_PLAIN_NUMBER = /^-?\d{1,15}(\.\d{1,4})?$/;

function setPlainNumber(cell: ExcelJS.Cell, value: string, format: string | null, state: { textFallback: boolean }): void {
  if (!EXACT_PLAIN_NUMBER.test(value) || value.replace(/[-.]/g, '').length > 15) {
    cell.value = value;
    cell.alignment = { horizontal: 'right' };
    state.textFallback = true;
    return;
  }
  cell.value = Number(value);
  if (format) cell.numFmt = format;
}

/**
 * One sheet: header lines, a frozen header row, then the table. Money goes through `setMoney` (the only
 * money-to-number conversion), `balance` columns become an amount column and a Dr/Cr column, dates are real
 * date cells. Group, subtotal and total rows are bold; subtotal and total rows get a top border. No colours,
 * no formulas: every total is a value computed upstream in decimal.js.
 */
export async function writeReportWorkbook(model: ReportSheetModel): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  addReportSheet(workbook, model);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** T-2005: several report sheets in one workbook, each set to print landscape on one page width. */
export async function writeWorkbook(models: ReportSheetModel[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  for (const model of models) {
    const sheet = addReportSheet(workbook, model);
    sheet.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function addReportSheet(workbook: ExcelJS.Workbook, model: ReportSheetModel): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(model.sheetName.slice(0, 31));
  const state = { textFallback: false };

  for (const line of model.headerLines) sheet.addRow([line]);
  sheet.getRow(1).font = { bold: true, size: 14 };
  sheet.getRow(2).font = { bold: true, size: 12 };
  sheet.addRow([]);

  // Physical column index of each logical column (a balance takes two).
  const start = new Map<string, number>();
  const headers: string[] = [];
  for (const column of model.columns) {
    start.set(column.key, headers.length + 1);
    headers.push(column.label);
    if (column.kind === 'balance') headers.push(model.sideHeader);
  }
  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true };
  headerRow.eachCell((cell, index) => {
    const column = model.columns.find((c) => start.get(c.key) === index);
    cell.alignment = { horizontal: column && column.kind !== 'text' && column.kind !== 'date' ? 'right' : 'left' };
    cell.border = { bottom: { style: 'thin' } };
  });
  const headerRowNumber = headerRow.number;

  for (const item of model.rows) {
    const row = sheet.addRow([]);
    for (const column of model.columns) {
      const index = start.get(column.key)!;
      const cell = row.getCell(index);
      const value = item.cells[column.key] ?? null;
      if (value === null) continue;
      if (column.kind === 'balance' && typeof value === 'object') {
        setMoney(cell, value.amount, state);
        row.getCell(index + 1).value = value.side;
        continue;
      }
      if (typeof value === 'object') continue; // a balance in a non-balance column: not produced by any table
      switch (column.kind) {
        case 'date':
          if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
            cell.value = isoToUtcDate(value.slice(0, 10));
            cell.numFmt = EXCEL_DATE_FORMAT;
          } else cell.value = value;
          break;
        case 'money':
        case 'signed_money':
          setMoney(cell, value, state);
          break;
        case 'count':
          setPlainNumber(cell, value, '0', state);
          break;
        case 'quantity':
          setPlainNumber(cell, value, null, state);
          break;
        case 'percent':
          setPlainNumber(cell, value, null, state);
          break;
        default:
          cell.value = value;
          if (column.align && column.align !== 'left') cell.alignment = { horizontal: column.align };
      }
    }
    const first = row.getCell(1);
    if (item.depth > 0) first.alignment = { ...first.alignment, indent: Math.min(item.depth, 6) };
    if (item.kind !== 'data') styleRow(row, { bold: true, topBorder: item.kind === 'subtotal' || item.kind === 'total' });
  }

  for (const note of model.footnotes) {
    sheet.addRow([]);
    sheet.addRow([note]);
  }
  if (state.textFallback) {
    sheet.addRow([]);
    sheet.addRow([model.textAmountNote]);
  }

  headers.forEach((_, index) => {
    sheet.getColumn(index + 1).width = 18;
  });
  const textWidth = (column: ReportSheetModel['columns'][number]): number => (column.kind === 'text' ? 34 : column.kind === 'date' ? 12 : 18);
  for (const column of model.columns) sheet.getColumn(start.get(column.key)!).width = textWidth(column);
  sheet.views = [{ state: 'frozen', ySplit: headerRowNumber }];

  return sheet;
}

// ------------------------------------------------------------------ template workbook (T-1903)

export interface TemplateColumn {
  header: string;
  /** `money` = Indian-format 2 dp, `quantity` = plain number (up to 4 dp), `date` = real date cell, `count` = integer. */
  kind: 'text' | 'money' | 'quantity' | 'count' | 'date';
  width?: number;
  /** Excel date format for a `date` column; defaults to `dd-mm-yyyy`. */
  dateFormat?: string;
}

export interface TemplateSheet {
  /** Cut to Excel's 31 characters. */
  name: string;
  /** Free lines above the table (cover and working-paper sheets); omit for an offline-tool template, whose header is row 1. */
  preamble?: string[];
  columns: TemplateColumn[];
  /** One entry per column: a decimal string, an ISO date for a `date` column, text, or null for a blank cell. */
  rows: { cells: (string | null)[]; bold?: boolean; topBorder?: boolean }[];
}

/**
 * Plain header + rows sheets, no report preamble unless asked. Money goes through `setMoney` (the one money-to-number
 * conversion); no formulas, no fills. An empty sheet still has its header row, as the offline tool's import expects.
 */
export async function writeTemplateWorkbook(sheets: TemplateSheet[], options: { textAmountNote?: string } = {}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const state = { textFallback: false };
  for (const spec of sheets) {
    const sheet = workbook.addWorksheet(spec.name.slice(0, 31));
    for (const line of spec.preamble ?? []) sheet.addRow([line]);
    if (spec.preamble && spec.preamble.length > 0) {
      sheet.getRow(1).font = { bold: true, size: 14 };
      sheet.addRow([]);
    }
    const headerRow = sheet.addRow(spec.columns.map((c) => c.header));
    headerRow.font = { bold: true };
    headerRow.eachCell((cell, index) => {
      const kind = spec.columns[index - 1]!.kind;
      cell.alignment = { horizontal: kind === 'text' || kind === 'date' ? 'left' : 'right', wrapText: true };
      cell.border = { bottom: { style: 'thin' } };
    });
    for (const item of spec.rows) {
      const row = sheet.addRow([]);
      spec.columns.forEach((column, i) => {
        const value = item.cells[i] ?? null;
        if (value === null || value === '') return;
        const cell = row.getCell(i + 1);
        switch (column.kind) {
          case 'money':
            setMoney(cell, value, state);
            break;
          case 'quantity':
            setPlainNumber(cell, value, null, state);
            break;
          case 'count':
            setPlainNumber(cell, value, '0', state);
            break;
          case 'date':
            if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
              cell.value = isoToUtcDate(value.slice(0, 10));
              cell.numFmt = column.dateFormat ?? EXCEL_DATE_FORMAT;
            } else cell.value = value;
            break;
          default:
            cell.value = value;
        }
      });
      if (item.bold) styleRow(row, { bold: true, topBorder: item.topBorder === true });
    }
    spec.columns.forEach((column, index) => {
      sheet.getColumn(index + 1).width = column.width ?? (column.kind === 'text' ? 28 : column.kind === 'date' ? 14 : 18);
    });
    sheet.views = [{ state: 'frozen', ySplit: headerRow.number }];
  }
  if (state.textFallback && options.textAmountNote) {
    for (const sheet of workbook.worksheets) {
      sheet.addRow([]);
      sheet.addRow([options.textAmountNote]);
    }
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
