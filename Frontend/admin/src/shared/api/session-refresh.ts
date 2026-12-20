import { refresh as refreshTokens } from './auth.js';
import type { RefreshResult } from './auth.js';
import { ApiError } from './client.js';
import { readStoredSession, writeStoredSession } from './tokens.js';
import type { StoredSession } from './tokens.js';

/**
 * The one place that calls `POST /auth/refresh` (T-0605 D5), used by the page-load bootstrap
 * and by the 401 interceptor alike.
 *
 * Tabs take turns through the Web Locks API (`navigator.locks`), so two tabs never present the
 * same refresh token at once. Inside the lock the stored token is re-read, so a tab that waited
 * uses whatever the winning tab just persisted, and the rotated token is written back before
 * the lock is released. Where Web Locks is missing the refresh runs unlocked: the server's
 * reuse grace window (T-0605 D1) then absorbs the overlap.
 */

/** Why a session ended, as the key under `auth:signOutReason.*`. */
export type SignOutReason = 'signedOutElsewhere' | 'sessionExpired' | 'sessionEnded';

export type RefreshOutcome =
  /** A new token pair. `snapshot` is the stored session the refresh ran against (user, scope, permissions). */
  | { kind: 'ok'; tokens: RefreshResult; snapshot: StoredSession }
  /** The server definitively rejected the token (401) and storage still held it. */
  | { kind: 'ended'; reason: SignOutReason }
  /**
   * Nothing is stored, another tab signed out while this one waited, or storage now holds a
   * DIFFERENT user's session. The caller ends its own session locally and must not touch storage.
   */
  | { kind: 'none' }
  /** Network failure, 429, 5xx or any other non-401: the session is intact, try again later. */
  | { kind: 'transient'; retryAfterMs?: number | undefined };

const LOCK_NAME = 'booksERP.admin.refresh';

function reasonFor(error: ApiError): SignOutReason {
  switch (error.reason) {
    case 'SESSION_SUPERSEDED':
      return 'signedOutElsewhere';
    case 'SESSION_EXPIRED':
      return 'sessionExpired';
    default:
      return 'sessionEnded';
  }
}

async function attempt(): Promise<RefreshOutcome> {
  let stored = readStoredSession();
  // Two tries at most: the second only when a 401 arrives while storage already holds a newer token (D6).
  for (let tries = 0; tries < 2; tries += 1) {
    if (!stored) {
      return { kind: 'none' };
    }
    const presented = stored.refreshToken;
    try {
      const tokens = await refreshTokens({ refreshToken: presented });
      // Persist the rotated token before the lock is released. Re-read first: if a sign-out
      // cleared storage meanwhile, writing would resurrect the session.
      const current = readStoredSession();
      if (current && current.user.id !== stored.user.id) {
        // Another tab signed a different user in while this request was in flight. That tab owns
        // storage now: write nothing, and let the caller end this tab's session locally.
        return { kind: 'none' };
      }
      if (current) {
        writeStoredSession({ ...current, refreshToken: tokens.refreshToken });
      }
      return { kind: 'ok', tokens, snapshot: stored };
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) {
        return {
          kind: 'transient',
          retryAfterMs: error instanceof ApiError ? error.retryAfterMs : undefined,
        };
      }
      const latest = readStoredSession();
      if (!latest) {
        return { kind: 'none' };
      }
      if (latest.refreshToken !== presented && latest.user.id === stored.user.id) {
        // Another tab rotated the token while this request was in flight: use the newer one.
        stored = latest;
        continue;
      }
      if (latest.user.id !== stored.user.id) {
        return { kind: 'none' };
      }
      return { kind: 'ended', reason: reasonFor(error) };
    }
  }
  return { kind: 'ended', reason: 'sessionEnded' };
}

export function refreshSession(): Promise<RefreshOutcome> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) {
    return attempt();
  }
  return (async () => locks.request(LOCK_NAME, attempt))();
}
