import { create } from 'zustand';

import type { AuthSuccess, RefreshResult } from '../api/auth.js';
import type { SignOutReason } from '../api/session-refresh.js';
import { SESSION_STORAGE_KEY, clearStoredSession, readStoredSession, writeStoredSession } from '../api/tokens.js';
import type { StoredSession } from '../api/tokens.js';

/**
 * Client-state store for the session (HANDOFF §2.3's Zustand choice, T-0208).
 * Lives in `shared/` — not `app/` — because `shared/api/client.ts` needs to
 * read the token and attach headers, and FSD forbids `shared/` importing
 * from `app/` (HANDOFF §4.2).
 *
 * `accessToken` is memory-only and never persisted (T-0208 decision #1).
 * `user` / `defaultScope` / `permissions` / `activeCompanyId` are persisted
 * to `localStorage` (via `shared/api/tokens.ts`) as an *advisory* cache —
 * the server remains the authority (HANDOFF §4.4); see tokens.ts's doc
 * comment for why no cleaner option exists yet (T-0208 decision #2).
 */

export type SessionStatus = 'bootstrapping' | 'authenticated' | 'anonymous';

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  mfaEnabled: boolean;
}

export interface DefaultScope {
  scopeType: 'platform' | 'partner' | 'ca_firm' | 'company';
  scopeId: string | null;
}

/**
 * Why a sign-out happened, as a code (T-0605 D8). The login page translates it through
 * `auth:signOutReason.<code>`; the store never holds English.
 */
export type SignOutReasonKey = SignOutReason;

interface SessionState {
  status: SessionStatus;
  accessToken: string | null;
  user: SessionUser | null;
  defaultScope: DefaultScope | null;
  permissions: string[];
  activeCompanyId: string | null;
  /**
   * Set by `signOut(reason)`, read once by `RequireAuth`'s redirect to
   * carry a message (e.g. "signed out on another device") to `/login` via
   * router state. Deliberately not persisted — it only matters for the one
   * navigation immediately following a sign-out.
   */
  signOutReason: SignOutReasonKey | null;
  /**
   * Incremented every time `signOut()` runs. `client.ts`'s refresh flow reads
   * this value before starting the `/auth/refresh` round-trip and rechecks it
   * when the response lands — if it changed, a sign-out (or a fresh sign-in)
   * happened while the refresh was in flight, so its result must be discarded
   * instead of being applied to (or torn down from under) whatever session is
   * current by then. Fixes the reviewer-found race where a stale refresh
   * silently reversed a `SESSION_REVOKED` sign-out (T-0208 rejection fix).
   */
  sessionEpoch: number;

  /** Populates the store from a successful `/auth/login` (or an equivalent bootstrap re-derivation — see AuthProvider.tsx) and persists the snapshot. Also bumps `sessionEpoch` (see below) so a refresh left in flight from a previous session can never land on top of this new one. */
  signIn: (result: AuthSuccess) => void;
  /**
   * Clears session state and storage. `SESSION_REVOKED` and a failed refresh
   * both call this with no prior refresh attempt (T-0208 decision #3).
   *
   * `reason` is optional because most callers (bootstrap failure, a plain
   * logout, a failed refresh) have no message to report — only an explicit
   * new reason ever overwrites `signOutReason`; calling `signOut()` again
   * with none leaves whatever reason is already set untouched, so a sibling
   * request's plain sign-out can't silently erase the message an earlier
   * `SESSION_REVOKED` sign-out just set (T-0208 rejection fix #2).
   */
  signOut: (reason?: SignOutReasonKey) => void;
  /**
   * Applies a new token pair from a silent `/auth/refresh` without touching
   * the rest of the snapshot, and persists the rotated refresh token. `epoch`
   * must be the `sessionEpoch` value read by the caller before it started the
   * refresh request — a mismatch (or `user` already being `null`) means the
   * session moved on while the request was in flight, and the refresh is
   * discarded rather than applied (T-0208 rejection fix).
   */
  applyRefresh: (tokens: Pick<RefreshResult, 'accessToken' | 'refreshToken'>, epoch: number) => void;
  /**
   * Ends THIS tab's session without touching storage: another tab holds (or has cleared) the
   * stored session, so removing it would sign that tab out too (T-0605 D9, review follow-up).
   */
  endLocalSession: () => void;
  /** The only way `activeCompanyId` may change — never a hand-typed value (see this ticket's rule on tenant context). */
  setActiveCompany: (companyId: string | null) => void;
}

function persistCurrentSnapshot(
  state: Pick<SessionState, 'user' | 'defaultScope' | 'permissions' | 'activeCompanyId'>,
  refreshToken: string,
): void {
  if (!state.user) {
    // No identity to snapshot yet — nothing to persist.
    return;
  }
  const snapshot: StoredSession = {
    refreshToken,
    user: state.user,
    defaultScope: state.defaultScope,
    permissions: state.permissions,
    activeCompanyId: state.activeCompanyId,
  };
  writeStoredSession(snapshot);
}

export const useSessionStore = create<SessionState>((set, get) => ({
  status: 'bootstrapping',
  accessToken: null,
  user: null,
  defaultScope: null,
  permissions: [],
  activeCompanyId: null,
  signOutReason: null,
  sessionEpoch: 0,

  signIn: (result) => {
    set((state) => ({
      status: 'authenticated',
      accessToken: result.accessToken,
      user: result.user,
      defaultScope: result.defaultScope,
      permissions: result.permissions,
      signOutReason: null,
      // A fresh sign-in also starts a new epoch (T-0208 rejection fix #2):
      // without this, a refresh left in flight from a *previous* session
      // could still land afterwards and its epoch check would pass (it never
      // changed), letting stale tokens/rotated-refresh-token apply under the
      // new session's snapshot.
      sessionEpoch: state.sessionEpoch + 1,
    }));
    persistCurrentSnapshot(get(), result.refreshToken);
  },

  signOut: (reason) => {
    clearStoredSession();
    set((state) => ({
      status: 'anonymous',
      accessToken: null,
      user: null,
      defaultScope: null,
      permissions: [],
      activeCompanyId: null,
      // Only an explicit new reason replaces whatever is already set — see
      // the doc comment on `signOut` above (T-0208 rejection fix #1).
      signOutReason: reason ?? state.signOutReason,
      sessionEpoch: state.sessionEpoch + 1,
    }));
  },

  applyRefresh: (tokens, epoch) => {
    const state = get();
    if (state.sessionEpoch !== epoch || state.user === null) {
      // A sign-out happened while this refresh was in flight (or there is no
      // authenticated session to refresh at all) — discard the result rather
      // than reviving a session that is no longer current (T-0208 rejection
      // fix, defense in depth alongside the epoch check above).
      return;
    }
    set({ status: 'authenticated', accessToken: tokens.accessToken });
    const stored = readStoredSession();
    if (stored && stored.user.id !== state.user.id) {
      // Another tab's different user owns storage now; never overwrite it.
      return;
    }
    persistCurrentSnapshot(get(), tokens.refreshToken);
  },

  endLocalSession: () => {
    set((current) => ({
      status: 'anonymous',
      accessToken: null,
      user: null,
      defaultScope: null,
      permissions: [],
      activeCompanyId: null,
      sessionEpoch: current.sessionEpoch + 1,
    }));
  },

  setActiveCompany: (companyId) => {
    set({ activeCompanyId: companyId });
    const stored = readStoredSession();
    if (stored) {
      writeStoredSession({ ...stored, activeCompanyId: companyId });
    }
  },
}));

/**
 * Cross-tab sync (T-0605 D9). The `storage` event fires only in the OTHER tabs. If another tab
 * removed the session, or stored a different user's, this tab ends its own session without
 * touching storage: it either holds nothing, or holds the other tab's new session. A rotated
 * token for the same user is ignored; the next refresh re-reads storage anyway.
 */
function handleStorageEvent(event: StorageEvent): void {
  if (event.key !== null && event.key !== SESSION_STORAGE_KEY) {
    return;
  }
  const state = useSessionStore.getState();
  if (state.status !== 'authenticated') {
    return;
  }
  const stored = readStoredSession();
  if (stored && stored.user.id === state.user?.id) {
    return;
  }
  useSessionStore.setState((current) => ({
    status: 'anonymous',
    accessToken: null,
    user: null,
    defaultScope: null,
    permissions: [],
    activeCompanyId: null,
    sessionEpoch: current.sessionEpoch + 1,
  }));
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', handleStorageEvent);
}
