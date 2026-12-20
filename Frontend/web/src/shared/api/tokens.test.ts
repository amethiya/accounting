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
      refreshToken: 'a-refresh-token',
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

  it('returns null when refreshToken is present but the rest of the shape is hand-edited away', () => {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ refreshToken: 'still-here', user: null, permissions: [], activeCompanyId: null }),
    );
    expect(readStoredSession()).toBeNull();
  });

  it('clearStoredSession removes the key entirely', () => {
    writeStoredSession({
      refreshToken: 'a-refresh-token',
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
