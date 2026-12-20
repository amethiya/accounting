/**
 * RFC 4180 CSV writer with formula-injection protection (T-0404, OWASP "CSV
 * injection"). No library: the format is small and the guard must be exact.
 */
/** UTF-8 byte-order mark, so Excel opens the file as UTF-8 (₹ and non-Latin names survive). */
export declare const CSV_BOM = "\uFEFF";
export declare const CSV_EOL = "\r\n";
export type CsvCellKind = 'text' | 'number' | 'date';
/**
 * One CSV field. Only TEXT cells get the injection guard (a leading `'`):
 * numeric cells are never prefixed, so a negative balance stays `-1500.00`.
 * A field containing `,`, `"`, CR or LF is double-quoted with `"` doubled.
 */
export declare function csvCell(value: string | null | undefined, options: {
    kind: CsvCellKind;
}): string;
export declare function csvRow(cells: string[]): string;
