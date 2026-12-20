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
import { type ColumnMappingDetails, type ExtractGstr2bRequest, type ExtractGstr2bResponse, type ExtractReceiptRequest, type ExtractReceiptResponse, type ExtractStatementRequest, type ExtractStatementResponse, type ParserErrorCode, type ParserHealthResponse } from '@books/shared';
/**
 * The parser understood the request and refused THIS file (T-0401 typed error
 * envelope, or a 2xx that broke the contract). Retrying the same file cannot
 * change the outcome, so the worker treats it as non-retryable. Anything that
 * merely means "the parser is unavailable" stays an `AppError
 * PARSER_UNAVAILABLE` instead, which is retried.
 */
export declare class ParserRejectedError extends Error {
    readonly code: ParserErrorCode | 'CONTRACT_MISMATCH';
    /** Present for COLUMN_MAPPING_REQUIRED / COLUMN_MAPPING_INVALID. */
    readonly details?: ColumnMappingDetails;
    constructor(code: ParserErrorCode | 'CONTRACT_MISMATCH', message: string, details?: ColumnMappingDetails);
}
/**
 * Call from a BullMQ worker only. Throws `ParserRejectedError` when the parser
 * refuses the file (non-retryable) and `AppError PARSER_UNAVAILABLE` for
 * everything else that went wrong (retryable).
 */
export declare function extractStatement(request: ExtractStatementRequest): Promise<ExtractStatementResponse>;
/** Call from a BullMQ worker only. Typed refusals become `ParserRejectedError` (T-1505 D5). */
export declare function extractReceipt(request: ExtractReceiptRequest): Promise<ExtractReceiptResponse>;
/** Call from a BullMQ worker only (T-1904). Typed refusals become `ParserRejectedError`. */
export declare function extractGstr2b(request: ExtractGstr2bRequest): Promise<ExtractGstr2bResponse>;
/**
 * The one deliberate exception to the "workers only" rule above — see the
 * file header comment. Used by GET /api/v1/health.
 */
export declare function checkParserHealth(): Promise<ParserHealthResponse>;
