import type { StatementFailureCode } from '@books/shared';

/**
 * English fallback for `failure_message` per failure code (T-0402 *Display
 * messages*, T-0502 D8). The UI translates the CODE (`failureCode`); this text
 * is only stored for traceability and `curl`. It is always derived from the
 * code, never from the parser's own error message. Nothing here may ever
 * include a password or a full account number.
 */
const FAILURE_MESSAGES: Record<StatementFailureCode, string> = {
  PASSWORD_REQUIRED: 'This PDF is password-protected. Retry with its password.',
  PASSWORD_INCORRECT: 'The password did not open this PDF.',
  SCANNED_PDF_UNSUPPORTED:
    'This looks like a scanned statement. Only downloaded (digital) PDFs are supported for now.',
  NO_TRANSACTIONS_FOUND: 'No transaction table was found in this PDF.',
  UNREADABLE_FILE: 'This file could not be read as a PDF.',
  INVALID_REQUEST: 'Processing failed. Retry, and contact support if it fails again.',
  FILE_NOT_FOUND: 'Processing failed. Retry, and contact support if it fails again.',
  UNSUPPORTED_FILE_TYPE: 'This file type is not supported.',
  TOO_MANY_PAGES: 'The statement has more than 500 pages. Split it and upload the parts.',
  SPREADSHEET_ENCRYPTED:
    'This spreadsheet is password-protected. Remove the password in Excel, save, and upload again.',
  TOO_MANY_ROWS: 'The file has more than 50,000 rows. Split it and upload the parts.',
  COLUMN_MAPPING_REQUIRED:
    "We couldn't match this file's columns automatically. Map them once, and we'll remember it for this bank account.",
  COLUMN_MAPPING_INVALID: "The column mapping didn't match this file. Please map the columns again.",
  COLUMN_MAPPING_CHANGED: "This file's columns changed since last time. Please map them again.",
  CONTRACT_MISMATCH: 'Processing failed. Retry, and contact support if it fails again.',
  PARSER_UNAVAILABLE: 'The statement reader was unavailable. Retry in a moment.',
  INTERNAL: 'Processing failed. Retry, and contact support if it fails again.',
};

const GENERIC_FAILURE = 'Processing failed. Retry, and contact support if it fails again.';

/** Accepts any string: a legacy or unknown code (for example `CONTRACT_MISMATCH`) gets the generic text. */
export function failureMessageFor(code: string): string {
  return (FAILURE_MESSAGES as Record<string, string | undefined>)[code] ?? GENERIC_FAILURE;
}
