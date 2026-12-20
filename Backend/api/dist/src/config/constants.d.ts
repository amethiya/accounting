/** Base path for every route (HANDOFF §6.5). */
export declare const API_PREFIX = "/api/v1";
/** Reported by GET /api/v1/health; bump alongside package.json's version. */
export declare const API_VERSION = "0.1.0";
/** How long a single dependency health check may take before it's marked down. */
export declare const HEALTH_CHECK_TIMEOUT_MS = 3000;
/** Timeout for any HTTP call to Backend/parser (lib/parser-client.ts). */
export declare const PARSER_REQUEST_TIMEOUT_MS = 15000;
/**
 * Timeout for POST /v1/extract/statement (lib/parser-client.ts). Extraction of
 * a large statement is real work, unlike the health check, so it gets its own,
 * much longer budget than PARSER_REQUEST_TIMEOUT_MS (T-0402).
 */
export declare const PARSER_EXTRACT_TIMEOUT_MS = 120000;
/** Upload size cap for every statement file type (bytes). */
export declare const STATEMENT_MAX_FILE_BYTES: number;
/** A row below this confidence counts toward `lowConfidenceCount`. Decimal string; compared with decimal.js, never a float. */
export declare const STATEMENT_LOW_CONFIDENCE = "0.80";
/** Minimum normalised-Levenshtein similarity for a fuzzy party match (statement.detection.ts). */
export declare const STATEMENT_FUZZY_THRESHOLD = 0.88;
/** Keys shorter than this never fuzzy-match (and a prefix match needs the shorter key at least this long). */
export declare const STATEMENT_FUZZY_MIN_KEY_LENGTH = 10;
/** Hard cap on transaction rows in one party-ledger export (T-0404): above it the request is a 422, never a partial file. */
export declare const STATEMENT_EXPORT_MAX_ROWS = 50000;
/** D1: one receipt file, at most 10 MB. */
export declare const EXPENSE_RECEIPT_MAX_BYTES: number;
/** D6: minimum name similarity for a fuzzy vendor match. */
export declare const RECEIPT_PARTY_MATCH_MIN = 0.85;
/** D6: a parser field confidence below this is marked "check this". Decimal-free: it is a score, never money. */
export declare const RECEIPT_LOW_CONFIDENCE = 0.8;
/** D6: an implied GST rate matches an active rate only within this many percentage points. */
export declare const RECEIPT_IMPLIED_RATE_TOLERANCE = "0.5";
/** D4: a receipt `processing` for longer than this at start-up is treated as abandoned and re-queued. */
export declare const RECEIPT_STALE_PROCESSING_MINUTES = 10;
