import type { ErrorCode, ErrorReason, ErrorReasonParams, FieldIssue } from '@books/shared';

import { ERROR_CATALOG, renderEn, type CatalogEntry } from './error-catalog.js';
import { fieldsFromIssues } from './validation-messages.en.js';

/** Optional extras on an `AppError`. `cause` goes to the log only, never to the client. */
export interface AppErrorOptions {
  fieldIssues?: Record<string, FieldIssue[]>;
  /** Structured data sent as `error.details` (T-2301: contrast violations). */
  details?: Record<string, unknown>;
  cause?: unknown;
  /**
   * Only for a reason that wraps another AppError (STATEMENT_POST_ROW_FAILED):
   * the response takes the WRAPPED error's status and code, which themselves
   * came from the catalogue. A caller can inherit a status, never pick one.
   */
  wraps?: AppError;
}

/**
 * A reason with no params takes none; one whose params are all optional may omit them;
 * any other requires them, typed per reason (T-0502 D6).
 */
type ArgsFor<R extends ErrorReason> = string extends keyof ErrorReasonParams[R]
  ? [params?: undefined, options?: AppErrorOptions]
  : object extends ErrorReasonParams[R]
    ? [params?: ErrorReasonParams[R], options?: AppErrorOptions]
    : [params: ErrorReasonParams[R], options?: AppErrorOptions];

/**
 * The one error type every layer above the database (and any HTTP client
 * like lib/parser-client.ts) throws. Constructed from a `reason` and its
 * typed `params` only: the coarse `code`, the HTTP status and the English
 * fallback `message` all come from `ERROR_CATALOG`, so no call site writes
 * prose or picks a status. plugins/error-handler.plugin.ts turns this into the
 * { error: { code, reason, message, params, fields, fieldIssues } } envelope
 * (HANDOFF §6.5): never build that shape by hand elsewhere.
 */
export class AppError<R extends ErrorReason = ErrorReason> extends Error {
  readonly reason: R;
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly params?: Record<string, string | number>;
  readonly fieldIssues?: Record<string, FieldIssue[]>;
  readonly details?: Record<string, unknown>;
  /** English fallback for `fieldIssues`; derived, never set by a caller. */
  readonly fields?: Record<string, string[]>;

  constructor(reason: R, ...args: ArgsFor<R>) {
    const params = args[0] as Record<string, string | number> | undefined;
    const options = args[1];
    const entry: CatalogEntry = ERROR_CATALOG[reason];
    super(
      renderEn(entry.en, params, (name) => {
        console.warn(`AppError ${reason}: missing param "${name}" for the English message.`);
      }),
      options?.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = 'AppError';
    this.reason = reason;
    this.code = options?.wraps?.code ?? entry.code;
    this.statusCode = options?.wraps?.statusCode ?? entry.status;
    // Assigned conditionally so an absent value stays genuinely absent
    // under exactOptionalPropertyTypes, instead of being set to `undefined`.
    if (params !== undefined && Object.keys(params).length > 0) {
      this.params = params;
    }
    if (options?.details !== undefined) this.details = options.details;
    if (options?.fieldIssues !== undefined) {
      this.fieldIssues = options.fieldIssues;
      this.fields = fieldsFromIssues(options.fieldIssues);
    }
  }
}
