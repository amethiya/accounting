import { beforeEach, describe, expect, it } from 'vitest';

import { readPreference, THEME_MODE_STORAGE_KEY, writePreference } from './theme-mode.js';
import { clearStoredSession } from '../api/tokens.js';
import { useSessionStore } from '../model/session.store.js';
import { resetSessionForTest, seedStoredSession, SESSION_STORAGE_KEY } from '../testing/sessionTestUtils.js';

/**
 * T-0311 §Theme-mode mechanics: "Theme state is independent of session state. A
 * theme preference survives logout, while tokens.ts's key is cleared on logout."
 * Uses distinct storage keys by construction (`THEME_MODE_STORAGE_KEY` !==
 * `SESSION_STORAGE_KEY`) — this test locks in the *behaviour*, not just the keys.
 */
describe('theme preference is independent of session state', () => {
  beforeEach(() => {
    resetSessionForTest();
    window.localStorage.removeItem(THEME_MODE_STORAGE_KEY);
  });

  it('uses a different localStorage key than the session', () => {
    expect(THEME_MODE_STORAGE_KEY).not.toBe(SESSION_STORAGE_KEY);
  });

  it('signOut() clears the session key but leaves the theme-mode key untouched', () => {
    writePreference('dark');
    seedStoredSession();

    useSessionStore.getState().signOut();

    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(readPreference()).toBe('dark');
    expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('dark');
  });

  it('clearing the stored session directly (as tokens.ts does on logout) never touches the theme key', () => {
    writePreference('light');
    seedStoredSession();

    clearStoredSession();

    expect(readPreference()).toBe('light');
  });
});
