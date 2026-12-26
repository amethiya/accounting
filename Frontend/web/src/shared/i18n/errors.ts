import type { ErrorReason } from '@books/shared';

import { i18n } from './instance.js';
import { ApiError } from '../api/client.js';
import { formatDate, isIsoDate } from '../lib/dates.js';
import type errorsEn from './locales/en/errors.json';

/** `errors:reason.*` carries exactly one entry per `ErrorReason` (a plural reason has `_one` /
 * `_other` forms). A missing entry, or one left behind for a removed reason, fails typecheck. */
type StripPlural<K> = K extends `${infer R}_${'one' | 'other'}` ? R : K;
type ReasonKeysInLocale = StripPlural<keyof typeof errorsEn.reason>;
export const reasonCoverage: Record<ErrorReason, true> = {} as Record<ReasonKeysInLocale, true>;
export const reasonNoStale: Record<ReasonKeysInLocale, true> = {} as Record<ErrorReason, true>;

/**
 * Off since T-0504: the UI never renders the server's English `message` (T-0501 D6). The
 * switch and its branches stay for one release so a rollback is a one-line change.
 */
// remove after M5 (open question: envelope message/fields removal)
export const ALLOW_SERVER_MESSAGE_FALLBACK = false;

type Params = Record<string, string | number>;

/** `t` for keys only known at runtime (a reason or code from the wire). The static keys in
 * this app stay fully typed; these dynamic ones are guarded by `exists`. */
const translateDynamic = i18n.t.bind(i18n) as unknown as (key: string, options?: object) => string;

function lookup(key: string, params?: Params): string | null {
  // `params` goes to `exists` too, so a plural entry (`key_one` / `key_other`) is found by its `count`.
  return i18n.exists(key, params ?? {}) ? translateDynamic(key, params ?? {}) : null;
}

/** The words for one reason, with any date in it written the way the app writes dates. Null for an unknown reason. */
export function reasonText(reason: string, params: Params = {}): string | null {
  const shown = Object.fromEntries(Object.entries(params).map(([key, value]) => [key, typeof value === 'string' && isIsoDate(value) ? formatDate(value) : value]));
  return lookup(`errors:reason.${reason}`, shown);
}

/** Reasons that may arrive wrapped in `REVIEW_SUBMIT_BLOCKED` and have their own, more useful wording. */
const SUBMIT_BLOCKED_SPECIFIC: ReadonlySet<string> = new Set(['EXPENSE_VENDOR_BILL_DUPLICATE']);

/**
 * Turns an API failure into text the user can read, in the active language.
 *
 * Order: the fine-grained `reason` (`errors:reason.<REASON>`, filled by T-0503/T-0504), the
 * server message for a 409 while D6 is on, the coarse `code` (`errors:code.<CODE>`), the
 * server message for an unknown code while D6 is on, then the generic client text. A network
 * failure (status 0) always gets `errors:client.network`.
 */
export function translateApiError(error: unknown): string {
  if (!(error instanceof ApiError)) return i18n.t('errors:client.unknown');
  if (error.status === 0) return i18n.t('errors:client.network');

  // A submit refused for a reason the author can act on names it in `params.reason` (T-4211 D4c): say that instead of the generic text.
  if (error.reason === 'REVIEW_SUBMIT_BLOCKED') {
    const wrapped = error.params?.['reason'];
    if (typeof wrapped === 'string' && SUBMIT_BLOCKED_SPECIFIC.has(wrapped)) {
      const { reason: _wrapped, ...rest } = error.params ?? {};
      const specific = lookup(`errors:reason.${wrapped}`, rest);
      if (specific) return specific;
    }
  }

  if (error.reason) {
    const byReason = reasonText(error.reason, error.params);
    if (byReason) return byReason;
  }

  const hasServerMessage = ALLOW_SERVER_MESSAGE_FALLBACK && error.message.length > 0;
  // A 409 carries a specific, human sentence from the service ("A customer named X already
  // exists"); the generic CONFLICT wording would throw that away.
  if (hasServerMessage && error.status === 409) return error.message;

  const byCode = lookup(`errors:code.${error.code}`, error.params);
  if (byCode) return byCode;
  if (hasServerMessage) return error.message;
  return i18n.t('errors:client.unknown');
}

/** The text for one field-level problem: its code's wording when the `validation`
 * namespace has it, otherwise the server's English message while D6 is on. */
export function translateFieldIssue(
  issue: { code: string; params?: Params | undefined } | undefined,
  fallbackMessage: string | undefined,
): string {
  if (issue) {
    const text = lookup(`validation:code.${issue.code}`, issue.params);
    // A wording whose number never arrived would show its raw placeholder.
    if (text && !text.includes('{{')) return text;
  }
  if (ALLOW_SERVER_MESSAGE_FALLBACK && fallbackMessage) return fallbackMessage;
  return i18n.t('errors:client.invalidValue');
}

/**
 * The text for a failed request shown beside one form field: the first coded problem of any of
 * `fields` (`validation:code.<CODE>`), otherwise the whole failure through `translateApiError`.
 */
export function translateApiFieldError(error: unknown, fields: readonly string[]): string {
  if (error instanceof ApiError && error.status !== 0) {
    for (const field of fields) {
      const issue = error.fieldIssues?.[field]?.[0];
      if (issue) return translateFieldIssue(issue, undefined);
    }
  }
  return translateApiError(error);
}
