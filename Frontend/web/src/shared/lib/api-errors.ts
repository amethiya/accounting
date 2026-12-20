import { ERROR_CODES } from '@books/shared';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { ApiError } from '../api/client.js';
import { encodeFieldIssue, i18n, translateApiError, translateFieldIssue } from '../i18n/index.js';

export interface ApplyApiErrorResult {
  /** A page-level `Alert` message the caller should render, or `null` when every problem was mapped onto a field. */
  banner: string | null;
  /** The record is gone (404) — the caller toasts "This record no longer exists", closes the panel and invalidates. */
  notFound: boolean;
  /** A network failure (status 0) — the caller keeps the form's values intact rather than resetting anything. */
  offline: boolean;
}

/**
 * Maps a mutation's `ApiError` onto form field errors and/or a banner
 * message, per T-0311 WP-E1's error-mapping table:
 *
 * | Error | UI behaviour |
 * |---|---|
 * | 400 `VALIDATION_FAILED` / 409 **with** `fields` | `setError` on every known field with a validation token (see `shared/i18n/fieldErrors.ts`); unknown keys collected into the banner; a 409 also keeps its `translateApiError` banner |
 * | 409 without `fields` | banner from `translateApiError` |
 * | 404 | `notFound: true` (caller toasts, closes, invalidates) |
 * | 403 `FORBIDDEN` | banner from `errors:client.forbiddenAction` |
 * | status 0 | banner from `errors:client.network`, `offline: true` |
 * | anything else | banner from `translateApiError` (reason, code, then the server message while T-0501 D6 is on) |
 *
 * Does not itself toast, close a panel or invalidate a query — those are
 * side effects only the caller (a `master-detail-panel`/`upsert-*` form)
 * knows how to perform, so this stays a pure mapping plus the one
 * unavoidable side effect (`setError`) baked into its name.
 */
export function applyApiError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  knownFields: readonly Path<T>[],
): ApplyApiErrorResult {
  if (!(error instanceof ApiError)) {
    return { banner: translateApiError(error), notFound: false, offline: false };
  }

  if (error.status === 0) {
    return { banner: translateApiError(error), notFound: false, offline: true };
  }

  if (error.status === 404) {
    return { banner: null, notFound: true, offline: false };
  }

  if (error.code === ERROR_CODES.FORBIDDEN) {
    return { banner: i18n.t('errors:client.forbiddenAction'), notFound: false, offline: false };
  }

  if ((error.status === 400 || error.status === 409) && error.fields) {
    const unknownMessages: string[] = [];
    for (const [field, messages] of Object.entries(error.fields)) {
      const issue = error.fieldIssues?.[field]?.[0];
      if ((knownFields as readonly string[]).includes(field)) {
        // A token, not text: the field renders it through `useFieldErrorText`, so it follows a language switch.
        // Without a code (a legacy `fields`-only response) the server's message is carried as is.
        setError(field as Path<T>, { type: 'server', message: issue ? encodeFieldIssue(issue) : (messages[0] ?? '') });
      } else {
        unknownMessages.push(translateFieldIssue(issue, messages[0]));
      }
    }
    // A 409 always keeps its banner (T-0503 AC 7: "A party with this name already exists" beside the
    // field's "This already exists"); a 400 shows one only for problems no field could take.
    if (error.status === 409) unknownMessages.unshift(translateApiError(error));
    return { banner: unknownMessages.length ? unknownMessages.join(' ') : null, notFound: false, offline: false };
  }

  return { banner: translateApiError(error), notFound: false, offline: false };
}
