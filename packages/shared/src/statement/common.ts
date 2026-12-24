import { z } from 'zod';

import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Vocabulary shared by every Statement Engine schema (T-0402, M2-D14).
 * Enum values mirror the `statement_*` Postgres enums in migration 0007; the
 * parser-contract enums (`fileType`, `statementChannel`) are reused, not
 * redefined, so the API, the UI and the parser cannot drift apart.
 */

export const statementUploadStatus = z.enum(['queued', 'processing', 'needs_mapping', 'parsed', 'failed', 'discarded']);
export type StatementUploadStatus = z.infer<typeof statementUploadStatus>;

export const statementBalanceCheck = z.enum(['ok', 'mismatch', 'unavailable']);
export type StatementBalanceCheck = z.infer<typeof statementBalanceCheck>;

/** Debit (money out) = purchase side; credit (money in) = sales side (PO-3). */
export const statementSide = z.enum(['purchase', 'sales']);
export type StatementSide = z.infer<typeof statementSide>;

export const statementMappingOrigin = z.enum(['auto', 'remembered', 'user']);
export type StatementMappingOrigin = z.infer<typeof statementMappingOrigin>;

export const statementMappingSourceKind = z.enum(['spreadsheet', 'csv']);
export type StatementMappingSourceKind = z.infer<typeof statementMappingSourceKind>;

/**
 * Codes for warnings the Node ingest engine raises (T-0502 D9). The UI
 * translates `statement:upload.warning.<CODE>`. Parser warnings stay free
 * text from Python and carry no code.
 */
export const STATEMENT_WARNING_CODES = ['ACCOUNT_NUMBER_MISMATCH', 'REMEMBERED_MAPPING_IGNORED', 'READ_BY_AI'] as const;
export type StatementWarningCode = (typeof STATEMENT_WARNING_CODES)[number];

/** Params per engine warning code. Last four digits only, never a full account number. */
export interface StatementWarningParams {
  ACCOUNT_NUMBER_MISMATCH: { detectedLast4: string; accountLast4: string };
}

/**
 * A warning attached to an upload, from the parser or from the ingest engine.
 * `code` and `params` are optional so stored warnings written before T-0502
 * (and every parser warning) still parse; `message` stays as the English fallback.
 */
export const statementWarning = z.object({
  source: z.enum(['parser', 'engine']),
  code: z.enum(STATEMENT_WARNING_CODES).optional(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  message: z.string(),
});
export type StatementWarning = z.infer<typeof statementWarning>;

/**
 * A money value in a RESPONSE: a decimal string with exactly two decimals
 * (`NUMERIC(18,2)` end to end, HANDOFF §9.7). Never a JSON number.
 */
export const money = z.string().regex(/^-?\d+\.\d{2}$/, VALIDATION_CODES.MONEY_FORMAT_INVALID);
