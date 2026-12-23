import { STATEMENT_PASSWORD_MAX_LENGTH } from '@books/shared';
import { z } from 'zod';

import { ACCEPTED_EXTENSIONS, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB, fileExtension } from '../../../entities/statement-upload/index.js';
import { encodeFieldIssue } from '../../../shared/i18n/index.js';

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
