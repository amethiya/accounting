import { STATEMENT_PASSWORD_MAX_LENGTH } from '@books/shared';
import { z } from 'zod';

import { encodeFieldIssue } from '../../../shared/i18n/index.js';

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

/** Field problems are validation tokens (`validation:code.<CODE>`), translated where they show (T-0504 D5). */
export const uploadFormSchema = z.object({
  bankAccountId: z.string().min(1, encodeFieldIssue({ code: 'SELECTION_REQUIRED' })),
  file: z
    .custom<File | null>((value) => value === null || value instanceof File)
    .superRefine((file, ctx) => {
      if (file === null) {
        ctx.addIssue({ code: 'custom', message: encodeFieldIssue({ code: 'FILE_REQUIRED' }) });
        return;
      }
      if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(fileExtension(file.name))) {
        ctx.addIssue({ code: 'custom', message: encodeFieldIssue({ code: 'FILE_TYPE_UNSUPPORTED' }) });
      } else if (file.size > MAX_UPLOAD_BYTES) {
        ctx.addIssue({
          code: 'custom',
          message: encodeFieldIssue({ code: 'FILE_TOO_LARGE', params: { maxMb: MAX_UPLOAD_MB } }),
        });
      } else if (file.size === 0) {
        ctx.addIssue({ code: 'custom', message: encodeFieldIssue({ code: 'FILE_EMPTY' }) });
      }
    }),
  password: z
    .string()
    .max(STATEMENT_PASSWORD_MAX_LENGTH, encodeFieldIssue({ code: 'TOO_LONG', params: { max: STATEMENT_PASSWORD_MAX_LENGTH } })),
});

export type UploadFormValues = z.infer<typeof uploadFormSchema>;
