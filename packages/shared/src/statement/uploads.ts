import { z } from 'zod';

import { listQuery } from '../pagination.js';
import {
  columnMapping,
  columnMappingDetails,
  fileType,
  isoDate,
  signedMoneyString,
} from '../parser-contract.js';
import {
  statementBalanceCheck,
  statementMappingOrigin,
  statementUploadStatus,
  statementWarning,
} from './common.js';

/**
 * Every value `statement_uploads.failure_code` can hold (T-0502 D8): the
 * parser's codes plus the Node-owned `PARSER_UNAVAILABLE`, `INTERNAL` and
 * `COLUMN_MAPPING_CHANGED`. The UI translates `statement:upload.failure.<CODE>`.
 * The response field stays `z.string().nullable()`, so a legacy code still parses.
 */
export const STATEMENT_FAILURE_CODES = [
  'PASSWORD_REQUIRED',
  'PASSWORD_INCORRECT',
  'SCANNED_PDF_UNSUPPORTED',
  'NO_TRANSACTIONS_FOUND',
  'UNREADABLE_FILE',
  'INVALID_REQUEST',
  'FILE_NOT_FOUND',
  'UNSUPPORTED_FILE_TYPE',
  'TOO_MANY_PAGES',
  'SPREADSHEET_ENCRYPTED',
  'TOO_MANY_ROWS',
  'COLUMN_MAPPING_REQUIRED',
  'COLUMN_MAPPING_INVALID',
  'COLUMN_MAPPING_CHANGED',
  'CONTRACT_MISMATCH',
  'PARSER_UNAVAILABLE',
  'INTERNAL',
] as const;
export type StatementFailureCode = (typeof STATEMENT_FAILURE_CODES)[number];

/** Max length of an optional PDF password (never stored, never logged — M2-D11). */
export const STATEMENT_PASSWORD_MAX_LENGTH = 128;

/**
 * The non-file parts of `POST /statement/uploads`. Multipart bypasses the
 * type provider, so the handler validates these with this schema itself.
 * `password` is PDF-only; that cross-check lives in the service because it
 * depends on the detected file type.
 */
export const uploadStatementFields = z.object({
  bankAccountId: z.string().uuid(),
  password: z.string().min(1).max(STATEMENT_PASSWORD_MAX_LENGTH).optional(),
});
export type UploadStatementFields = z.infer<typeof uploadStatementFields>;

export const statementUploadResponse = z.object({
  id: z.string().uuid(),
  bankAccountId: z.string().uuid(),
  bankAccountName: z.string(),
  originalFilename: z.string(),
  fileSizeBytes: z.number().int(),
  fileType,
  status: statementUploadStatus,
  /** Set while `needs_mapping` (and kept after, for traceability). */
  mappingRequest: columnMappingDetails.nullable(),
  columnMapping: columnMapping.nullable(),
  columnMappingOrigin: statementMappingOrigin.nullable(),
  /** Detail endpoint only: the stored mapping for this bank account + source kind, to prefill the mapping form. */
  rememberedMapping: columnMapping.nullable().optional(),
  failureCode: z.string().nullable(),
  failureMessage: z.string().nullable(),
  attempts: z.number().int(),
  bankDetected: z.string().nullable(),
  parserUsed: z.string().nullable(),
  pageCount: z.number().int().nullable(),
  accountNumberDetected: z.string().nullable(),
  periodFrom: isoDate.nullable(),
  periodTo: isoDate.nullable(),
  /** Decimal strings, exactly as stored (NUMERIC(18,2)). */
  openingBalance: signedMoneyString.nullable(),
  closingBalance: signedMoneyString.nullable(),
  warnings: z.array(statementWarning),
  balanceCheck: statementBalanceCheck.nullable(),
  balanceMismatchCount: z.number().int(),
  rowCount: z.number().int(),
  lowConfidenceCount: z.number().int(),
  duplicateCount: z.number().int(),
  /** Live counts; exclude duplicates. */
  assignedCount: z.number().int(),
  unassignedCount: z.number().int(),
  uploadedBy: z.object({ id: z.string().uuid(), name: z.string() }),
  createdAt: z.string(),
  parsedAt: z.string().nullable(),
  discardedAt: z.string().nullable(),
});
export type StatementUploadResponse = z.infer<typeof statementUploadResponse>;

export const statementUploadAccepted = z.object({
  jobId: z.string(),
  upload: statementUploadResponse,
});
export type StatementUploadAccepted = z.infer<typeof statementUploadAccepted>;

/** `active` (the default) = everything except discarded. */
export const statementUploadListStatus = z.enum([
  'queued',
  'processing',
  'needs_mapping',
  'parsed',
  'failed',
  'discarded',
  'active',
]);

export const listStatementUploadsQuery = listQuery.extend({
  bankAccountId: z.string().uuid().optional(),
  status: statementUploadListStatus.default('active'),
});
export type ListStatementUploadsQuery = z.infer<typeof listStatementUploadsQuery>;

/** Body of `POST /statement/uploads/:id/mapping` (M2-D18). One definition for the UI form, the API and the parser request. */
export const submitColumnMappingBody = z.object({
  mapping: columnMapping,
  remember: z.boolean().default(true),
});
export type SubmitColumnMappingBody = z.infer<typeof submitColumnMappingBody>;

export const retryStatementUploadBody = z.object({
  password: z.string().min(1).max(STATEMENT_PASSWORD_MAX_LENGTH).optional(),
});
export type RetryStatementUploadBody = z.infer<typeof retryStatementUploadBody>;
