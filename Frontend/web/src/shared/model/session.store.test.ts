import { beforeEach, describe, expect, it } from 'vitest';

import { useSessionStore } from './session.store.js';
import { resetSessionForTest, SESSION_STORAGE_KEY, testAuthSuccess } from '../testing/sessionTestUtils.js';

/**
 * T-0208 ticket test list — "Token storage": `signIn` persists the refresh
 * token and the snapshot but never the access token (asserted directly
 * against `localStorage`); `signOut` removes the storage key entirely.
 */
describe('session store — token storage', () => {
  beforeEach(() => {
    resetSessionForTest();
  });

  it('signIn persists the refresh token and the snapshot, but never the access token', () => {
    const result = testAuthSuccess({
      accessToken: 'super-secret-access-token',
      refreshToken: 'the-refresh-token',
      permissions: ['sales.create', 'sales.view'],
    });

    useSessionStore.getState().signIn(result);

    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const stored = JSON.parse(raw as string) as Record<string, unknown>;

    expect(stored.refreshToken).toBe('the-refresh-token');
    expect(stored.permissions).toEqual(['sales.create', 'sales.view']);
    expect(stored.user).toMatchObject({ id: result.user.id, email: result.user.email });

    // The access token must never appear anywhere in the persisted blob.
    expect(raw).not.toContain('super-secret-access-token');
    expect(Object.keys(stored)).not.toContain('accessToken');

    // And never in sessionStorage either — it lives in memory only.
    expect(window.sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();

    // The in-memory store does hold it, so authenticated requests can use it.
    expect(useSessionStore.getState().accessToken).toBe('super-secret-access-token');
  });

  it('signOut removes the storage key entirely', () => {
    const result = testAuthSuccess();
    useSessionStore.getState().signIn(result);
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();

    useSessionStore.getState().signOut();

    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(useSessionStore.getState().status).toBe('anonymous');
    expect(useSessionStore.getState().accessToken).toBeNull();
    expect(useSessionStore.getState().user).toBeNull();
  });

  it('signOut carries the reason through for the next /login render, but never persists it', () => {
    useSessionStore.getState().signOut('signedOutElsewhere');
    expect(useSessionStore.getState().signOutReason).toBe('signedOutElsewhere');
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});
