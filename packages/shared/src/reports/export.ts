import { z } from 'zod';

/**
 * T-1702 D1/D3 - the neutral report table every export reads, and the export/print request bodies.
 * Labels are i18n keys in the server `reports` namespace, resolved at render time; the server writes no prose.
 */

/** D3: the most data rows one export may hold. The one place the number lives. */
export const EXPORT_ROW_LIMIT = 20_000;

export const REPORT_COLUMN_KINDS = ['text', 'date', 'money', 'signed_money', 'balance', 'quantity', 'count', 'percent'] as const;
export type ReportColumnKind = (typeof REPORT_COLUMN_KINDS)[number];

export const REPORT_ROW_KINDS = ['data', 'group', 'subtotal', 'total', 'note'] as const;
export type ReportRowKind = (typeof REPORT_ROW_KINDS)[number];

/** A balance cell: an unsigned decimal string and its side. */
export interface ReportBalanceCell {
  amount: string;
  side: 'dr' | 'cr';
}

/** A cell is a decimal/ISO/plain string, a balance, a label key (resolved in the requester's locale), or empty. */
export type ReportCell = string | ReportBalanceCell | { labelKey: string } | null;

export interface ReportTableColumn {
  key: string;
  labelKey: string;
  kind: ReportColumnKind;
  align?: 'left' | 'right' | 'center';
  /** T-1711: keep the cell on one line in the PDF (short codes and numbers such as a voucher number). Dates always do. */
  nowrap?: boolean;
}

export interface ReportTableRow {
  kind: ReportRowKind;
  /** 0..6, indentation of the first column. */
  depth: number;
  cells: Record<string, ReportCell>;
}

export interface ReportTableFilter {
  labelKey: string;
  value?: string;
  valueKey?: string;
}

/**
 * T-1711 - an optional block between the heading and the table: `lines` (a party block: "label: value" or just a
 * value) and `paragraphs` (letter text, an i18n key plus params). Params named `date`, `dateFrom`, `dateTo` are
 * formatted as dates and `amount` as Indian-grouped money at render time; `side` is a Dr/Cr code that is translated.
 */
export interface ReportPreambleLine {
  labelKey?: string;
  value: string;
}
export interface ReportPreambleParagraph {
  key: string;
  params?: Record<string, string>;
}
export interface ReportPreamble {
  lines: ReportPreambleLine[];
  paragraphs?: ReportPreambleParagraph[];
}

export interface ReportTable {
  titleKey: string;
  preamble?: ReportPreamble;
  subtitle: {
    range?: { from: string; to: string };
    asOf?: string;
    filters: ReportTableFilter[];
  };
  orientation: 'portrait' | 'landscape';
  columns: ReportTableColumn[];
  rows: ReportTableRow[];
  footnoteKeys?: string[];
}

export const reportExportFormat = z.enum(['xlsx', 'pdf']);
export type ReportExportFormat = z.infer<typeof reportExportFormat>;

/** The contract body: `confirmed` must be the literal `true` (HANDOFF 9.4). */
export const reportExportBody = z.object({
  format: reportExportFormat,
  params: z.record(z.unknown()),
  confirmed: z.literal(true),
});
export type ReportExportBody = z.infer<typeof reportExportBody>;

/**
 * What the route validates. `confirmed` is checked by the service so that a missing or false flag answers
 * `400 REPORTS_EXPORT_NOT_CONFIRMED` rather than a generic validation error.
 */
export const reportExportRequest = z.object({
  format: reportExportFormat,
  params: z.record(z.unknown()),
  confirmed: z.boolean().optional(),
});
export type ReportExportRequest = z.infer<typeof reportExportRequest>;

export const reportPrintBody = z.object({ params: z.record(z.unknown()) });
export type ReportPrintBody = z.infer<typeof reportPrintBody>;

/** T-6103: the report table as text in the reader's language, for a client without a screen of its own per report. */
export const REPORT_TABLE_ROWS = 300;
export const reportTableView = z.object({
  key: z.string(),
  title: z.string(),
  period: z.string().nullable(),
  filters: z.array(z.string()),
  columns: z.array(z.object({ key: z.string(), label: z.string(), kind: z.enum(REPORT_COLUMN_KINDS) })),
  rows: z.array(z.object({ kind: z.enum(REPORT_ROW_KINDS), depth: z.number().int(), cells: z.record(z.string()) })),
  footnotes: z.array(z.string()),
  /** True when only the first rows are here; a PDF has them all. */
  cut: z.boolean(),
});
export type ReportTableView = z.infer<typeof reportTableView>;
