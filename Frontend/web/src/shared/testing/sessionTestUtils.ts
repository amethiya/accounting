import type { ErrorCode } from '@books/shared';

import type { AuthSuccess } from '../api/auth.js';
import { clearStoredSession, writeStoredSession } from '../api/tokens.js';
import type { StoredSession } from '../api/tokens.js';
import { useSessionStore } from '../model/session.store.js';

/**
 * Test-only helpers for T-0208's suite (session store, bootstrap, client
 * interceptor). Nothing in `src/` outside `*.test.ts(x)` files imports this.
 */

/**
 * Mirrors the private `STORAGE_KEY` in `shared/api/tokens.ts` (deliberately
 * not exported there — it's the only module meant to touch `localStorage`).
 * Tests need this literal to assert directly against `localStorage`
 * (T-0208's "Token storage" test bullet), so it is defined once here.
 */
export const SESSION_STORAGE_KEY = 'booksERP.web.session';

const INITIAL_SESSION_STATE = {
  status: 'bootstrapping' as const,
  accessToken: null,
  user: null,
  defaultScope: null,
  permissions: [] as string[],
  activeCompanyId: null,
  actingContext: null,
  resolvedContext: null,
  via: null,
  contextStatus: 'ready' as const,
  signOutReason: null,
  sessionEpoch: 0,
};

/** Resets the singleton Zustand store and clears storage — call in `beforeEach`. */
export function resetSessionForTest(): void {
  clearStoredSession();
  useSessionStore.setState(INITIAL_SESSION_STATE);
}

export const TEST_USER = {
  id: 'user-1',
  email: 'demo@booksERP.dev',
  fullName: 'Demo User',
  mfaEnabled: false,
};

/** Writes a schema-valid stored session directly to storage, as `signIn` would leave behind. */
export function seedStoredSession(overrides: Partial<StoredSession> = {}): StoredSession {
  const session: StoredSession = {
    refreshToken: 'stored-refresh-token',
    user: TEST_USER,
    defaultScope: null,
    permissions: [],
    activeCompanyId: null,
    ...overrides,
  };
  writeStoredSession(session);
  return session;
}

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** An error as the API sends it; `reason` is what the portals translate into the words a person sees. */
export function errorResponse(status: number, code: ErrorCode | string, message: string, reason?: string): Response {
  return jsonResponse(status, { error: { code, message, ...(reason ? { reason } : {}) } });
}

/** A schema-valid `AuthSuccess` payload, as a real `/auth/login` (or `/auth/refresh` + snapshot) response would shape it. */
export function testAuthSuccess(overrides: Partial<AuthSuccess> = {}): AuthSuccess {
  return {
    accessToken: 'access-token-1',
    accessTokenExpiresInSeconds: 900,
    refreshToken: 'refresh-token-1',
    refreshTokenExpiresInSeconds: 86400,
    user: TEST_USER,
    defaultScope: null,
    permissions: [],
    ...overrides,
  };
}

export function refreshResultBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    accessToken: 'access-token-2',
    accessTokenExpiresInSeconds: 900,
    refreshToken: 'refresh-token-2',
    refreshTokenExpiresInSeconds: 86400,
    ...overrides,
  };
}
