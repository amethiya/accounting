/** What a statement file may be. Shared by the one-file sheet and the many-clients upload (T-2622). */
export const MAX_UPLOAD_MB = 25;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const ACCEPTED_EXTENSIONS = ['pdf', 'xlsx', 'xls', 'csv'] as const;
/** `accept` for the file input: extensions plus their MIME types. A convenience only — the server checks the content. */
export const ACCEPT_ATTRIBUTE = [
  '.pdf',
  '.xlsx',
  '.xls',
  '.csv',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
].join(',');

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

export function isPdfFile(file: File | null): boolean {
  return file !== null && fileExtension(file.name) === 'pdf';
}
