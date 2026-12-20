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
export declare const INDIAN_MONEY_FORMAT = "[>=10000000]##\\,##\\,##\\,##0.00;[>=100000]##\\,##\\,##0.00;##,##0.00";
export declare const EXCEL_DATE_FORMAT = "dd-mm-yyyy";
export declare function toExcelNumber(decimalString: string): number | null;
export declare const LEDGER_HEADERS: readonly ["Party", "Masters party", "Date", "Narration", "Reference", "Bank account", "Statement file", "Side", "Money out (Dr)", "Money in (Cr)", "Bank balance", "Party running net (In − Out)"];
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
/** No fill colours: bold and borders only, so a white-label partner's export stays brand-free. */
export declare function buildLedgerWorkbook(model: LedgerWorkbookModel): Promise<Buffer>;
export type ReportSheetKind = 'text' | 'date' | 'money' | 'signed_money' | 'balance' | 'quantity' | 'count' | 'percent';
export interface ReportSheetModel {
    /** Rows 1-4: company name, report title, period/as-of and filters, generated-at. Already in the requester's language. */
    headerLines: string[];
    sheetName: string;
    /** Header of the second column a `balance` column is split into. */
    sideHeader: string;
    columns: {
        key: string;
        label: string;
        kind: ReportSheetKind;
        align?: 'left' | 'right' | 'center';
    }[];
    rows: {
        kind: 'data' | 'group' | 'subtotal' | 'total' | 'note';
        depth: number;
        /** Text, ISO date, decimal string or a balance; labels are already resolved. */
        cells: Record<string, string | {
            amount: string;
            side: string;
        } | null>;
    }[];
    footnotes: string[];
    textAmountNote: string;
}
/**
 * One sheet: header lines, a frozen header row, then the table. Money goes through `setMoney` (the only
 * money-to-number conversion), `balance` columns become an amount column and a Dr/Cr column, dates are real
 * date cells. Group, subtotal and total rows are bold; subtotal and total rows get a top border. No colours,
 * no formulas: every total is a value computed upstream in decimal.js.
 */
export declare function writeReportWorkbook(model: ReportSheetModel): Promise<Buffer>;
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
    rows: {
        cells: (string | null)[];
        bold?: boolean;
        topBorder?: boolean;
    }[];
}
/**
 * Plain header + rows sheets, no report preamble unless asked. Money goes through `setMoney` (the one money-to-number
 * conversion); no formulas, no fills. An empty sheet still has its header row, as the offline tool's import expects.
 */
export declare function writeTemplateWorkbook(sheets: TemplateSheet[], options?: {
    textAmountNote?: string;
}): Promise<Buffer>;
