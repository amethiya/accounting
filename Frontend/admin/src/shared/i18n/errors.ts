import type { ErrorReason } from '@books/shared';

import { i18n } from './instance.js';
import { ApiError } from '../api/client.js';
import type errorsEn from './locales/en/errors.json';

/** The reasons this portal can receive: the request, internal, auth, session, tenancy, RBAC, GST (platform GST rules, T-1916), BRAND (T-2301), AUDIT (T-4701, used by T-4721), WEBSITE (T-5002) and PLAN / SUBSCRIPTION / BILLING / REFERRAL (T-2201), USERS and SUPPORT (M45, M46), BACKUP (T-6001) and AI (M57) groups. Of the GST connection (T-7101) only the switch: the others come from sending a company's document. */
type PortalErrorReason = 'CLIENT_ROLE_ALWAYS_OFFERED' | 'GST_CONNECT_NOT_READY' | Exclude<PortalGroup, `GST_CONNECT_${string}`>;
type PortalGroup = Extract<ErrorReason, `${'AI' | 'REQUEST' | 'INTERNAL' | 'AUTH' | 'SESSION' | 'TENANCY' | 'RBAC' | 'GST' | 'BRAND' | 'AUDIT' | 'WEBSITE' | 'PLAN' | 'SUBSCRIPTION' | 'BILLING' | 'REFERRAL' | 'USERS' | 'SUPPORT' | 'BACKUP'}_${string}`>;

/** `errors:reason.*` carries exactly one entry per portal reason. A missing entry, or one left
 * behind for a removed reason, fails typecheck. */
type ReasonKeysInLocale = keyof typeof errorsEn.reason;
export const reasonCoverage: Record<PortalErrorReason, true> = {} as Record<ReasonKeysInLocale, true>;
export const reasonNoStale: Record<ReasonKeysInLocale, true> = {} as Record<PortalErrorReason, true>;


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
  return i18n.exists(key, params ?? {}) ? translateDynamic(key, params ?? {}) : null;
}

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

  if (error.reason) {
    const byReason = lookup(`errors:reason.${error.reason}`, error.params);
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
