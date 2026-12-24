import { isValidationCode, toFieldIssue } from '@books/shared';
import type { FieldIssue } from '@books/shared';
import type { ZodIssue } from 'zod';

import { ALLOW_SERVER_MESSAGE_FALLBACK, translateFieldIssue } from './errors.js';
import { i18n } from './instance.js';
import { useAppTranslation } from './useAppTranslation.js';

type Params = Record<string, string | number>;

/** Splits a validation code from its JSON params inside a form-field error token (T-0503 D2). */
const SEPARATOR = '␟';

/**
 * A react-hook-form error carries only a string, so a field problem travels as a token: a
 * `ValidationCode`, then `SEPARATOR` and JSON params when the wording needs any. The token is
 * translated where it is shown (`useFieldErrorText`), so an error already on screen follows a
 * language switch. Only this file builds or reads the format.
 */
export function encodeFieldIssue(issue: { code: string; params?: Params | undefined }): string {
  if (!issue.params || Object.keys(issue.params).length === 0) return issue.code;
  return `${issue.code}${SEPARATOR}${JSON.stringify(issue.params)}`;
}

export function decodeFieldIssue(token: string): FieldIssue | null {
  const [code = '', rawParams] = token.split(SEPARATOR);
  if (!isValidationCode(code)) return null;
  if (rawParams === undefined) return { code };
  try {
    const params = JSON.parse(rawParams) as Params;
    return { code, params };
  } catch {
    return { code };
  }
}

/** The token for one Zod issue, through the same table the API uses (`toFieldIssue`). */
export function zodIssueToken(issue: ZodIssue): string {
  return encodeFieldIssue(toFieldIssue(issue));
}

/** Text for a field-error token. A string that is not a known code is a missed migration: it
 * renders `validation:code.INVALID` and warns once per string in development (T-0504 C). */
export function translateFieldToken(token: string): string {
  const issue = decodeFieldIssue(token);
  if (issue) return translateFieldIssue(issue, undefined);
  if (ALLOW_SERVER_MESSAGE_FALLBACK) return translateFieldIssue(undefined, token);
  warnOnce(token);
  return i18n.t('validation:code.INVALID');
}

const warned = new Set<string>();
function warnOnce(token: string): void {
  if (!import.meta.env.DEV || warned.has(token)) return;
  warned.add(token);
  console.warn(`[i18n] A field error is not a validation code and was shown as "invalid": ${JSON.stringify(token)}`);
}

/**
 * `const fieldError = useFieldErrorText()`, then `fieldError(errors.name?.message)`. Re-renders
 * on a language change, so shown errors switch language in place without losing form values.
 */
export function useFieldErrorText(): (message: string | undefined) => string | undefined {
  useAppTranslation(['validation', 'errors']);
  return (message) => (message === undefined || message === '' ? undefined : translateFieldToken(message));
}
