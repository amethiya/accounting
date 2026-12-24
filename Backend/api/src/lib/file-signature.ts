/**
 * Magic-byte sniffing for uploaded bills and receipts. The type of a file is decided by its leading
 * bytes, never by the client's content type or file extension.
 */
export type SniffedImageOrPdf = { contentType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp'; extension: 'pdf' | 'jpg' | 'png' | 'webp' };

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

/** PDF `%PDF-`, JPEG `FF D8 FF`, PNG signature, WebP `RIFF????WEBP`; anything else is null. */
export function sniffPdfOrImage(head: Buffer): SniffedImageOrPdf | null {
  if (head.length >= 5 && head.subarray(0, 5).toString('latin1') === '%PDF-') return { contentType: 'application/pdf', extension: 'pdf' };
  if (head.length >= 3 && head.subarray(0, 3).equals(JPEG)) return { contentType: 'image/jpeg', extension: 'jpg' };
  if (head.length >= 8 && head.subarray(0, 8).equals(PNG)) return { contentType: 'image/png', extension: 'png' };
  if (head.length >= 12 && head.subarray(0, 4).toString('latin1') === 'RIFF' && head.subarray(8, 12).toString('latin1') === 'WEBP') {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  return null;
}

export type SniffedSpreadsheetOrCsv = {
  contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' | 'application/vnd.ms-excel' | 'text/csv';
  extension: 'xlsx' | 'xls' | 'csv';
};

const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/** True when `head` is UTF-8 text with no NUL bytes (a multi-byte character cut at the end of the head is tolerated). */
function isUtf8Text(head: Buffer): boolean {
  if (head.length === 0 || head.includes(0)) return false;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (let cut = 0; cut <= 3 && cut < head.length; cut += 1) {
    try {
      decoder.decode(head.subarray(0, head.length - cut));
      return true;
    } catch {
      // try again without the last (possibly partial) character
    }
  }
  return false;
}

/**
 * XLSX (zip `PK 03 04`), XLS (OLE2 header) or CSV (UTF-8 text). The extension must agree because a zip, an OLE file
 * or a text file says little about being a spreadsheet: a `.xlsx` that is plainly a Word or PowerPoint package is
 * refused; a `.csv` must be text. Anything else is null.
 */
export function sniffSpreadsheetOrCsv(head: Buffer, fileName: string): SniffedSpreadsheetOrCsv | null {
  const dot = fileName.lastIndexOf('.');
  const ext = dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : '';
  if (ext === 'xlsx' && head.length >= 4 && head.subarray(0, 4).equals(ZIP)) {
    const text = head.toString('latin1');
    if (text.includes('word/') || text.includes('ppt/')) return null;
    return { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' };
  }
  if (ext === 'xls' && head.length >= 8 && head.subarray(0, 8).equals(OLE)) return { contentType: 'application/vnd.ms-excel', extension: 'xls' };
  if (ext === 'csv' && isUtf8Text(head)) return { contentType: 'text/csv', extension: 'csv' };
  return null;
}

/** True when the first non-space byte (after an optional UTF-8 BOM) is `{`: a JSON object, which is all a GSTR-2B file is. */
export function looksLikeJson(head: Buffer): boolean {
  let i = head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 3 : 0;
  while (i < head.length && (head[i] === 0x20 || head[i] === 0x09 || head[i] === 0x0a || head[i] === 0x0d)) i += 1;
  return i < head.length && head[i] === 0x7b;
}

const GENERIC_TYPES = new Set(['', 'application/octet-stream']);
const DECLARED_OK: Record<string, string[]> = {
  'application/pdf': ['application/pdf', 'application/x-pdf'],
  'image/jpeg': ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  'image/png': ['image/png'],
  'image/webp': ['image/webp'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  'application/vnd.ms-excel': ['application/vnd.ms-excel'],
  'text/csv': ['text/csv', 'application/csv', 'text/plain', 'text/comma-separated-values', 'application/vnd.ms-excel'],
};
const EXTENSIONS: Record<string, string[]> = { pdf: ['pdf'], jpg: ['jpg', 'jpeg'], png: ['png'], webp: ['webp'], xlsx: ['xlsx'], xls: ['xls'], csv: ['csv'] };

/** PDF, image, spreadsheet or CSV: the sniffed type decides; the declared content type and the extension must agree with it. */
export function sniffAttachment(head: Buffer, fileName: string, declared: string): { contentType: string; extension: string } | null {
  const found = sniffPdfOrImage(head) ?? sniffSpreadsheetOrCsv(head, fileName);
  if (!found) return null;
  const dot = fileName.lastIndexOf('.');
  const ext = dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : '';
  if (ext !== '' && !EXTENSIONS[found.extension]!.includes(ext)) return null;
  const type = (declared.split(';')[0] ?? '').trim().toLowerCase();
  if (!GENERIC_TYPES.has(type) && !DECLARED_OK[found.contentType]!.includes(type)) return null;
  return found;
}
