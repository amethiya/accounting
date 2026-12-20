import type { ApiError } from '../../../shared/api/client.js';
import { translateApiError, translateFieldIssue } from '../../../shared/i18n/index.js';

/**
 * The server's answer for one form field: a fine-grained reason that belongs to the field, or the
 * first coded problem on any of the field's wire names. Undefined when the answer is not about it.
 */
export function serverFieldText(error: ApiError | null, fields: readonly string[], reasons: readonly string[] = []): string | undefined {
  if (!error) return undefined;
  if (error.reason && reasons.includes(error.reason)) return translateApiError(error);
  for (const field of fields) {
    const issue = error.fieldIssues?.[field]?.[0];
    if (issue) return translateFieldIssue(issue, undefined);
  }
  return undefined;
}

/** The error to show as a banner: everything that is not a version conflict and not already shown beside a field. */
export function bannerError(error: ApiError | null, fieldReasons: readonly string[], fieldNames: readonly string[]): ApiError | null {
  if (!error || error.reason === 'SETTINGS_VERSION_CONFLICT') return null;
  if (error.reason && fieldReasons.includes(error.reason)) return null;
  const wire = Object.keys(error.fieldIssues ?? {});
  if (wire.length > 0 && wire.every((name) => fieldNames.some((f) => name === f || name.startsWith(`${f}.`)))) return null;
  return error;
}
