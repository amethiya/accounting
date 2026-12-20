import { type ReportBalanceCell, type ReportCell, type ReportColumnKind, type ReportKey, type ReportTable } from '@books/shared';
import type { TFunction } from 'i18next';
/**
 * T-1702 D1/D3/D8 - helpers around the neutral report table: size guard, label resolution, text formatting for
 * the PDF, filenames. Pure functions; nothing here reads the database.
 */
/** D3: more than `EXPORT_ROW_LIMIT` data rows is a `422 REPORTS_EXPORT_TOO_LARGE`. */
export declare function assertExportSize(rows: number): void;
export declare function dataRowCount(table: ReportTable): number;
/** A money amount that is zero is left blank (a Day Book line is either a debit or a credit). */
export declare function moneyOrBlank(amount: string): string | null;
export declare const balanceCell: (b: ReportBalanceCell) => ReportBalanceCell;
/** The cell as plain text for the requester's language: labels resolved, money in lakh grouping, dates DD-MM-YYYY. */
export declare function cellText(kind: ReportColumnKind, cell: ReportCell, t: TFunction): string;
/** Subtitle lines (period or as-of, then filters) in the requester's language. */
export declare function subtitleLines(table: ReportTable, t: TFunction): {
    period: string | null;
    filters: string[];
};
/** T-1711: the preamble (party block and letter paragraphs) as plain text in the requester's language. */
export declare function preambleText(table: ReportTable, t: TFunction): {
    lines: string[];
    paragraphs: string[];
};
/** "Dd-mm-yyyy hh:mm" in IST. */
export declare function istStamp(date: Date): string;
/** D8: `<report-key>_<from>_<to>` or `<report-key>_<asOf>`, ASCII `[A-Za-z0-9_-]` only. */
export declare function fileBaseName(key: ReportKey, table: ReportTable): string;
