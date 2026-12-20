/**
 * RFC 4180 CSV writer with formula-injection protection (T-0404, OWASP "CSV
 * injection"). No library: the format is small and the guard must be exact.
 */
/** UTF-8 byte-order mark, so Excel opens the file as UTF-8 (₹ and non-Latin names survive). */
export const CSV_BOM = '﻿';
export const CSV_EOL = '\r\n';
/** Characters that make a spreadsheet treat a text cell as a formula. */
const FORMULA_LEADERS = new Set(['=', '+', '-', '@', '\t', '\r']);
/**
 * One CSV field. Only TEXT cells get the injection guard (a leading `'`):
 * numeric cells are never prefixed, so a negative balance stays `-1500.00`.
 * A field containing `,`, `"`, CR or LF is double-quoted with `"` doubled.
 */
export function csvCell(value, options) {
    if (value === null || value === undefined || value === '')
        return '';
    let text = value;
    if (options.kind === 'text' && FORMULA_LEADERS.has(text[0])) {
        text = `'${text}`;
    }
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
export function csvRow(cells) {
    return cells.join(',') + CSV_EOL;
}
//# sourceMappingURL=csv.js.map