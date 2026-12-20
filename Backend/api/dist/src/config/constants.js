/** Base path for every route (HANDOFF §6.5). */
export const API_PREFIX = '/api/v1';
/** Reported by GET /api/v1/health; bump alongside package.json's version. */
export const API_VERSION = '0.1.0';
/** How long a single dependency health check may take before it's marked down. */
export const HEALTH_CHECK_TIMEOUT_MS = 3000;
/** Timeout for any HTTP call to Backend/parser (lib/parser-client.ts). */
export const PARSER_REQUEST_TIMEOUT_MS = 15_000;
/**
 * Timeout for POST /v1/extract/statement (lib/parser-client.ts). Extraction of
 * a large statement is real work, unlike the health check, so it gets its own,
 * much longer budget than PARSER_REQUEST_TIMEOUT_MS (T-0402).
 */
export const PARSER_EXTRACT_TIMEOUT_MS = 120_000;
// ---------------------------------------------------------------- statement (T-0402)
/** Upload size cap for every statement file type (bytes). */
export const STATEMENT_MAX_FILE_BYTES = 25 * 1024 * 1024;
/** A row below this confidence counts toward `lowConfidenceCount`. Decimal string; compared with decimal.js, never a float. */
export const STATEMENT_LOW_CONFIDENCE = '0.80';
/** Minimum normalised-Levenshtein similarity for a fuzzy party match (statement.detection.ts). */
export const STATEMENT_FUZZY_THRESHOLD = 0.88;
/** Keys shorter than this never fuzzy-match (and a prefix match needs the shorter key at least this long). */
export const STATEMENT_FUZZY_MIN_KEY_LENGTH = 10;
/** Hard cap on transaction rows in one party-ledger export (T-0404): above it the request is a 422, never a partial file. */
export const STATEMENT_EXPORT_MAX_ROWS = 50_000;
// ---- Expense receipts (T-1505) ----
/** D1: one receipt file, at most 10 MB. */
export const EXPENSE_RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
/** D6: minimum name similarity for a fuzzy vendor match. */
export const RECEIPT_PARTY_MATCH_MIN = 0.85;
/** D6: a parser field confidence below this is marked "check this". Decimal-free: it is a score, never money. */
export const RECEIPT_LOW_CONFIDENCE = 0.8;
/** D6: an implied GST rate matches an active rate only within this many percentage points. */
export const RECEIPT_IMPLIED_RATE_TOLERANCE = '0.5';
/** D4: a receipt `processing` for longer than this at start-up is treated as abandoned and re-queued. */
export const RECEIPT_STALE_PROCESSING_MINUTES = 10;
//# sourceMappingURL=constants.js.map