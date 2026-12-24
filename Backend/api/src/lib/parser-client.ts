/**
 * HTTP client for Backend/parser (HANDOFF §6.4).
 *
 * IMPORTANT: this client may only ever be called from a BullMQ worker, never
 * from a request handler (HANDOFF §6.4, §9.15) — the Python service does real
 * extraction work and must not block the HTTP event loop.
 *
 * The ONE deliberate exception is the health check: modules/health/health.service.ts
 * calls `checkParserHealth()` directly from a request handler so that
 * GET /api/v1/health can report parser reachability synchronously, without a job.
 * Every other function here (`extractStatement`, `extractReceipt`, `extractGstr2b`) must only be
 * called from jobs/workers/*.
 */
import {
  extractGstr2bResponse,
  extractReceiptResponse,
  extractStatementResponse,
  parserErrorResponse,
  parserHealthResponse,
  PARSER_ROUTES,
  type ColumnMappingDetails,
  type ExtractGstr2bRequest,
  type ExtractGstr2bResponse,
  type ExtractReceiptRequest,
  type ExtractReceiptResponse,
  type ExtractStatementRequest,
  type ExtractStatementResponse,
  type ParserErrorCode,
  type ParserHealthResponse,
} from '@books/shared';
import type { ZodType, ZodTypeDef } from 'zod';

import { AppError } from '../common/errors.js';
import { PARSER_EXTRACT_TIMEOUT_MS, PARSER_REQUEST_TIMEOUT_MS } from '../config/constants.js';
import { env } from '../config/env.js';

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The parser understood the request and refused THIS file (T-0401 typed error
 * envelope, or a 2xx that broke the contract). Retrying the same file cannot
 * change the outcome, so the worker treats it as non-retryable. Anything that
 * merely means "the parser is unavailable" stays an `AppError
 * PARSER_UNAVAILABLE` instead, which is retried.
 */
export class ParserRejectedError extends Error {
  readonly code: ParserErrorCode | 'CONTRACT_MISMATCH';
  /** Present for COLUMN_MAPPING_REQUIRED / COLUMN_MAPPING_INVALID. */
  readonly details?: ColumnMappingDetails;

  constructor(code: ParserErrorCode | 'CONTRACT_MISMATCH', message: string, details?: ColumnMappingDetails) {
    super(message);
    this.name = 'ParserRejectedError';
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

interface CallOptions {
  timeoutMs: number;
  /** Statement extraction only: map 400/422 typed errors and contract drift to `ParserRejectedError`. */
  typedRejections: boolean;
}

const DEFAULT_CALL_OPTIONS: CallOptions = { timeoutMs: PARSER_REQUEST_TIMEOUT_MS, typedRejections: false };

/**
 * A parser-side failure as an `AppError` with no params (T-0502 D10). The URL,
 * status and Zod detail are internal: they are logged here, where they are
 * known, and kept as `cause`, but never reach a client. Logging here matters
 * because the callers (the BullMQ worker and the health check) never pass this
 * error through the HTTP error handler.
 */
function parserFailure(
  reason: 'PARSER_UNREACHABLE' | 'PARSER_BAD_RESPONSE' | 'PARSER_CONTRACT_MISMATCH',
  detail: string,
): AppError {
  console.error(`parser-client ${reason}: ${detail}`);
  return new AppError(reason, undefined, { cause: new Error(detail) });
}

async function callParser<TResponse>(
  path: string,
  init: RequestInit,
  // Input type is `unknown`: a response schema may carry `.default()`s, so its input and output types differ.
  responseSchema: ZodType<TResponse, ZodTypeDef, unknown>,
  options: CallOptions = DEFAULT_CALL_OPTIONS,
): Promise<TResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
  const url = new URL(path, env.PARSER_SERVICE_URL);

  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    // The URL and the underlying error are internal detail: log only, never the client (T-0502 D10).
    throw parserFailure('PARSER_UNREACHABLE', `Parser service unreachable at ${url.toString()}: ${toMessage(error)}`);
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    if (options.typedRejections && (response.status === 400 || response.status === 422)) {
      const rejection = parserErrorResponse.safeParse(await response.json().catch(() => null));
      if (rejection.success) {
        const { code, message, details } = rejection.data.error;
        throw new ParserRejectedError(code, message, details);
      }
    }
    throw parserFailure('PARSER_BAD_RESPONSE', `Parser service returned ${response.status} ${response.statusText} for ${url.toString()}`);
  }

  const body: unknown = await response.json();
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) {
    if (options.typedRejections) {
      throw new ParserRejectedError(
        'CONTRACT_MISMATCH',
        `Parser response did not match the contract for ${url.toString()}: ${parsed.error.message}`,
      );
    }
    // Contract drift: the parser answered, but not in the shape packages/shared
    // expects. This is exactly the failure mode HANDOFF §6.4 warns about.
    throw parserFailure(
      'PARSER_CONTRACT_MISMATCH',
      `Parser service response did not match the contract for ${url.toString()}: ${parsed.error.message}`,
    );
  }

  return parsed.data;
}

const jsonHeaders = { 'content-type': 'application/json' };

/**
 * Call from a BullMQ worker only. Throws `ParserRejectedError` when the parser
 * refuses the file (non-retryable) and `AppError PARSER_UNAVAILABLE` for
 * everything else that went wrong (retryable).
 */
export async function extractStatement(
  request: ExtractStatementRequest,
): Promise<ExtractStatementResponse> {
  return callParser(
    PARSER_ROUTES.extractStatement,
    { method: 'POST', headers: jsonHeaders, body: JSON.stringify(request) },
    extractStatementResponse,
    { timeoutMs: PARSER_EXTRACT_TIMEOUT_MS, typedRejections: true },
  );
}

/** Call from a BullMQ worker only. Typed refusals become `ParserRejectedError` (T-1505 D5). */
export async function extractReceipt(request: ExtractReceiptRequest): Promise<ExtractReceiptResponse> {
  return callParser(
    PARSER_ROUTES.extractReceipt,
    { method: 'POST', headers: jsonHeaders, body: JSON.stringify(request) },
    extractReceiptResponse,
    { timeoutMs: PARSER_EXTRACT_TIMEOUT_MS, typedRejections: true },
  );
}

/** Call from a BullMQ worker only (T-1904). Typed refusals become `ParserRejectedError`. */
export async function extractGstr2b(request: ExtractGstr2bRequest): Promise<ExtractGstr2bResponse> {
  return callParser(
    PARSER_ROUTES.extractGstr2b,
    { method: 'POST', headers: jsonHeaders, body: JSON.stringify(request) },
    extractGstr2bResponse,
    { timeoutMs: PARSER_EXTRACT_TIMEOUT_MS, typedRejections: true },
  );
}

/**
 * The one deliberate exception to the "workers only" rule above — see the
 * file header comment. Used by GET /api/v1/health.
 */
export async function checkParserHealth(): Promise<ParserHealthResponse> {
  return callParser(PARSER_ROUTES.health, { method: 'GET' }, parserHealthResponse);
}
