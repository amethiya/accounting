import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { applyMode, readPreference, resolveMode, THEME_MODE_STORAGE_KEY, writePreference } from './theme-mode.js';

/** Installs a fake `matchMedia` returning `matches` for `(prefers-color-scheme: dark)`. */
function stubMatchMedia(matches: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-color-scheme: dark)' ? matches : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe('theme-mode — resolveMode over preference × matchMedia', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('passes "light" and "dark" straight through, regardless of the OS setting', () => {
    stubMatchMedia(true);
    expect(resolveMode('light')).toBe('light');
    expect(resolveMode('dark')).toBe('dark');
  });

  it('"system" resolves to "dark" when the OS prefers dark', () => {
    stubMatchMedia(true);
    expect(resolveMode('system')).toBe('dark');
  });

  it('"system" resolves to "light" when the OS does not prefer dark', () => {
    stubMatchMedia(false);
    expect(resolveMode('system')).toBe('light');
  });

  it('"system" falls back to "light" when matchMedia is unavailable, instead of throwing', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(resolveMode('system')).toBe('light');
  });
});

describe('theme-mode — storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('readPreference returns "light" with nothing stored, even on a computer set to dark', () => {
    stubMatchMedia(true);
    expect(readPreference()).toBe('light');
    expect(resolveMode(readPreference())).toBe('light');
  });

  it('writePreference persists under THEME_MODE_STORAGE_KEY, and readPreference reads it back', () => {
    writePreference('dark');
    expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('dark');
    expect(readPreference()).toBe('dark');
  });

  it('a corrupt stored value becomes "light" rather than throwing', () => {
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'not-a-real-mode');
    expect(readPreference()).toBe('light');
  });

  it('writePreference never throws even when localStorage.setItem fails (private mode, quota)', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(() => writePreference('light')).not.toThrow();
    spy.mockRestore();
  });

  it('readPreference never throws even when localStorage.getItem fails', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    expect(readPreference()).toBe('light');
    spy.mockRestore();
  });
});

describe('theme-mode — applyMode', () => {
  it('sets both data-theme and the CSS color-scheme on the given root', () => {
    const root = document.createElement('html');
    applyMode('dark', root);
    expect(root.dataset.theme).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');

    applyMode('light', root);
    expect(root.dataset.theme).toBe('light');
    expect(root.style.colorScheme).toBe('light');
  });
});
