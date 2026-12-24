import { beforeEach, describe, expect, it } from 'vitest';

import { clearStoredSession, readStoredSession, writeStoredSession } from './tokens.js';
import type { StoredSession } from './tokens.js';
import { SESSION_STORAGE_KEY, TEST_USER } from '../testing/sessionTestUtils.js';

/**
 * T-0208 ticket test list — "Token storage": a malformed/corrupt stored blob
 * rehydrates as anonymous rather than throwing. `tokens.ts` is the module
 * `readStoredSession` lives in, so it's covered directly here as well as via
 * `AuthProvider`'s bootstrap behaviour.
 */
describe('tokens.ts — readStoredSession', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('returns null when nothing is stored', () => {
    expect(readStoredSession()).toBeNull();
  });

  it('round-trips a valid session written by writeStoredSession', () => {
    const session: StoredSession = {
      user: TEST_USER,
      defaultScope: { scopeType: 'company', scopeId: 'company-1' },
      permissions: ['sales.create'],
      activeCompanyId: 'company-1',
    };
    writeStoredSession(session);
    expect(readStoredSession()).toEqual(session);
  });

  it('returns null for unparseable JSON instead of throwing', () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, '{not valid json');
    expect(() => readStoredSession()).not.toThrow();
    expect(readStoredSession()).toBeNull();
  });

  it('returns null for well-formed JSON that does not match the schema', () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ hello: 'world' }));
    expect(readStoredSession()).toBeNull();
  });

  it('drops the refresh token an older version of the app stored here', () => {
    const session: StoredSession = { user: TEST_USER, defaultScope: null, permissions: [], activeCompanyId: null };
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ ...session, refreshToken: 'from-an-older-version' }));
    expect(readStoredSession()).toEqual(session);
  });

  it('clearStoredSession removes the key entirely', () => {
    writeStoredSession({
      user: TEST_USER,
      defaultScope: null,
      permissions: [],
      activeCompanyId: null,
    });
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();

    clearStoredSession();

    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(readStoredSession()).toBeNull();
  });
});
