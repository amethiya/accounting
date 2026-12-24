import { refresh as refreshTokens } from './auth.js';
import type { RefreshResult } from './auth.js';
import { ApiError } from './client.js';
import { readStoredSession } from './tokens.js';
import type { StoredSession } from './tokens.js';

/**
 * The one place that calls `POST /auth/refresh` (T-0605 D5), used by the page-load bootstrap
 * and by the 401 interceptor alike.
 *
 * Tabs take turns through the Web Locks API (`navigator.locks`), so two tabs never present the same refresh token at once:
 * the browser attaches whatever cookie the previous tab's answer set. Where Web Locks is missing the refresh runs
 * unlocked, and the server's reuse grace window (T-0605 D1) absorbs the overlap.
 */

/** Why a session ended, as the key under `auth:signOutReason.*`. */
export type SignOutReason = 'signedOutElsewhere' | 'sessionExpired' | 'sessionEnded' | 'passwordChanged' | 'twoStepOff';

export type RefreshOutcome =
  /** A new token pair. `snapshot` is the stored session the refresh ran against (user, scope, permissions). */
  | { kind: 'ok'; tokens: RefreshResult; snapshot: StoredSession }
  /** The server definitively rejected the token (401) and storage still holds this session. */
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
  const snapshot = readStoredSession();
  if (!snapshot) return { kind: 'none' };
  /** False once another tab has signed out, or signed in as somebody else, while the request was in flight. */
  const stillStored = () => readStoredSession()?.user.id === snapshot.user.id;
  try {
    const tokens = await refreshTokens({ userId: snapshot.user.id });
    return stillStored() ? { kind: 'ok', tokens, snapshot } : { kind: 'none' };
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) {
      return { kind: 'transient', retryAfterMs: error instanceof ApiError ? error.retryAfterMs : undefined };
    }
    return stillStored() ? { kind: 'ended', reason: reasonFor(error) } : { kind: 'none' };
  }
}

export function refreshSession(): Promise<RefreshOutcome> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) {
    return attempt();
  }
  return (async () => locks.request(LOCK_NAME, attempt))();
}
