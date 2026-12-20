/**
 * Magic-byte sniffing for uploaded bills and receipts. The type of a file is decided by its leading
 * bytes, never by the client's content type or file extension.
 */
export type SniffedImageOrPdf = {
    contentType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
    extension: 'pdf' | 'jpg' | 'png' | 'webp';
};
/** PDF `%PDF-`, JPEG `FF D8 FF`, PNG signature, WebP `RIFF????WEBP`; anything else is null. */
export declare function sniffPdfOrImage(head: Buffer): SniffedImageOrPdf | null;
export type SniffedSpreadsheetOrCsv = {
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' | 'application/vnd.ms-excel' | 'text/csv';
    extension: 'xlsx' | 'xls' | 'csv';
};
/**
 * XLSX (zip `PK 03 04`), XLS (OLE2 header) or CSV (UTF-8 text). The extension must agree because a zip, an OLE file
 * or a text file says little about being a spreadsheet: a `.xlsx` that is plainly a Word or PowerPoint package is
 * refused; a `.csv` must be text. Anything else is null.
 */
export declare function sniffSpreadsheetOrCsv(head: Buffer, fileName: string): SniffedSpreadsheetOrCsv | null;
/** True when the first non-space byte (after an optional UTF-8 BOM) is `{`: a JSON object, which is all a GSTR-2B file is. */
export declare function looksLikeJson(head: Buffer): boolean;
