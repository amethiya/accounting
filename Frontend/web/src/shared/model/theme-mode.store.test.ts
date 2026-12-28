import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { THEME_MODE_STORAGE_KEY } from '../lib/theme-mode.js';

/**
 * `shared/model/theme-mode.store.ts` wires its `matchMedia` listener as a
 * module-level side effect (mirroring the real app's single global listener),
 * so each test here imports a *fresh* copy of the module via `vi.resetModules()`
 * — otherwise every test after the first would observe a store already wired up
 * from a previous test's stubbed `matchMedia`.
 */
function stubMatchMedia() {
  const listeners = new Set<() => void>();
  const mql = {
    matches: false,
    media: '(prefers-color-scheme: dark)',
    addEventListener: vi.fn((_event: string, cb: () => void) => {
      listeners.add(cb);
    }),
    removeEventListener: vi.fn((_event: string, cb: () => void) => {
      listeners.delete(cb);
    }),
    fire() {
      for (const cb of listeners) cb();
    },
  };
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
  return mql;
}

describe('theme-mode store', () => {
  beforeEach(() => {
    vi.resetModules();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists the preference under booksERP.web.themeMode and updates resolved', async () => {
    stubMatchMedia();
    const { useThemeModeStore } = await import('./theme-mode.store.js');

    useThemeModeStore.getState().setPreference('dark');

    expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('dark');
    expect(useThemeModeStore.getState().preference).toBe('dark');
    expect(useThemeModeStore.getState().resolved).toBe('dark');
  });

  it('applies the resolved mode to document.documentElement on setPreference', async () => {
    stubMatchMedia();
    const { useThemeModeStore } = await import('./theme-mode.store.js');

    useThemeModeStore.getState().setPreference('dark');

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('a corrupt stored value rehydrates the store as "light"', async () => {
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'not-a-real-mode');
    stubMatchMedia();
    const { useThemeModeStore } = await import('./theme-mode.store.js');

    expect(useThemeModeStore.getState().preference).toBe('light');
  });

  it('attaches the matchMedia listener only while the preference is "system"', async () => {
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'system');
    const mql = stubMatchMedia();
    const { useThemeModeStore } = await import('./theme-mode.store.js');

    // Attached at import time, because the stored preference is 'system'.
    expect(mql.addEventListener).toHaveBeenCalledTimes(1);
    expect(mql.removeEventListener).toHaveBeenCalledTimes(0);

    useThemeModeStore.getState().setPreference('light');
    expect(mql.removeEventListener).toHaveBeenCalledTimes(1);

    useThemeModeStore.getState().setPreference('dark');
    // Switching between two non-system preferences re-syncs (detaches again,
    // harmlessly) but must not attach a second listener.
    expect(mql.addEventListener).toHaveBeenCalledTimes(1);

    useThemeModeStore.getState().setPreference('system');
    expect(mql.addEventListener).toHaveBeenCalledTimes(2);
  });

  it('reacts live to an OS preference change while "system" is selected', async () => {
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'system');
    const mql = stubMatchMedia();
    const { useThemeModeStore } = await import('./theme-mode.store.js');

    expect(useThemeModeStore.getState().resolved).toBe('light');

    mql.matches = true;
    mql.fire();

    expect(useThemeModeStore.getState().resolved).toBe('dark');
  });

  it('stops reacting to OS changes once switched away from "system"', async () => {
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'system');
    const mql = stubMatchMedia();
    const { useThemeModeStore } = await import('./theme-mode.store.js');

    useThemeModeStore.getState().setPreference('light');
    mql.matches = true;
    mql.fire();

    // No listener is attached any more, so resolved stays 'light' regardless
    // of the (now-irrelevant) OS flip.
    expect(useThemeModeStore.getState().resolved).toBe('light');
  });
});
