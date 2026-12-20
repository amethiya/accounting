import { AppError } from '../../common/errors.js';
import { STATEMENT_MAX_FILE_BYTES } from '../../config/constants.js';

/** Small shared helpers for the Statement services (T-0402/T-0403). Errors are raised with `new AppError(reason, params)`. */

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}

/** The upload size limit in whole megabytes, for the `maxMb` param. */
export const STATEMENT_MAX_FILE_MB = Math.round(STATEMENT_MAX_FILE_BYTES / (1024 * 1024));

/** `file` over the size limit; raised by the multipart reader and by the storage stream. */
export function fileTooLarge(): AppError {
  return new AppError(
    'STATEMENT_UPLOAD_FILE_TOO_LARGE',
    { maxMb: STATEMENT_MAX_FILE_MB },
    { fieldIssues: { file: [{ code: 'FILE_TOO_LARGE', params: { maxMb: STATEMENT_MAX_FILE_MB } }] } },
  );
}
