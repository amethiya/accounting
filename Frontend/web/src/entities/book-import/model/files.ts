import { BOOK_IMPORT_MAX_FILES, BOOK_IMPORT_SHEET_MAX_BYTES, BOOK_IMPORT_XML_MAX_BYTES } from '@books/shared';

const MB = 1024 * 1024;
export const XML_MAX_MB = BOOK_IMPORT_XML_MAX_BYTES / MB;
export const SHEET_MAX_MB = BOOK_IMPORT_SHEET_MAX_BYTES / MB;

export type FilesProblem = { code: 'type' | 'typeSheet' | 'mixed' } | { code: 'count'; max: number } | { code: 'size'; name: string; maxMb: number };

/** Checks the chosen files before sending them. Only old books come as Tally files; the other imports are sheets. The server checks again; this only saves a long upload that would be refused. */
export function checkBookFiles(files: readonly Pick<File, 'name' | 'size'>[], sheetsOnly = false): FilesProblem | null {
  if (files.length > BOOK_IMPORT_MAX_FILES) return { code: 'count', max: BOOK_IMPORT_MAX_FILES };
  let xml = 0;
  for (const file of files) {
    const name = file.name.toLowerCase();
    const isXml = !sheetsOnly && name.endsWith('.xml');
    if (!isXml && !name.endsWith('.xlsx') && !name.endsWith('.csv')) return { code: sheetsOnly ? 'typeSheet' : 'type' };
    if (isXml) xml += 1;
    const maxMb = isXml ? XML_MAX_MB : SHEET_MAX_MB;
    if (file.size > maxMb * MB) return { code: 'size', name: file.name, maxMb };
  }
  return xml > 0 && xml < files.length ? { code: 'mixed' } : null;
}
