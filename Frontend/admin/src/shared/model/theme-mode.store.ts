import { create } from 'zustand';

import { applyMode, readPreference, resolveMode, writePreference } from '../lib/theme-mode.js';
import type { ResolvedThemeMode, ThemeModePreference } from '../lib/theme-mode.js';

/**
 * Theme-mode client state (T-0311 D1). Owns the single OS-preference
 * (`matchMedia`) listener for the whole app, attached only while
 * `preference === 'system'` — switching to an explicit Light or Dark never
 * leaves a stale listener running. Independent of session state; see
 * `shared/lib/theme-mode.ts`'s doc comment.
 */
interface ThemeModeState {
  preference: ThemeModePreference;
  resolved: ResolvedThemeMode;
  /** Persists, resolves, applies to the document, and updates state — in that
   * order — so a caller never observes a state update that the DOM hasn't
   * caught up with yet. */
  setPreference: (preference: ThemeModePreference) => void;
}

export const useThemeModeStore = create<ThemeModeState>((set) => {
  const preference = readPreference();
  return {
    preference,
    resolved: resolveMode(preference),
    setPreference: (next) => {
      writePreference(next);
      const resolved = resolveMode(next);
      applyMode(resolved);
      set({ preference: next, resolved });
    },
  };
});

let detachSystemListener: (() => void) | null = null;

/**
 * Attaches (or detaches) the `matchMedia` change listener to match the current
 * preference. Exported so it can be wired once at bootstrap (`main.tsx`) and so
 * tests can drive it directly without mounting a component.
 */
export function syncSystemPreferenceListener(): void {
  detachSystemListener?.();
  detachSystemListener = null;

  if (useThemeModeStore.getState().preference !== 'system') {
    return;
  }

  let media: MediaQueryList;
  try {
    media = window.matchMedia('(prefers-color-scheme: dark)');
  } catch {
    // matchMedia unavailable — the resolved mode still applied once via
    // resolveMode(); it just won't live-update.
    return;
  }

  const onChange = () => {
    const resolved = resolveMode('system');
    applyMode(resolved);
    useThemeModeStore.setState({ resolved });
  };
  media.addEventListener('change', onChange);
  detachSystemListener = () => media.removeEventListener('change', onChange);
}

// Re-sync the listener every time the preference itself changes (attaching it
// when the user switches to System, detaching it when they switch away).
useThemeModeStore.subscribe((state, previous) => {
  if (state.preference !== previous.preference) {
    syncSystemPreferenceListener();
  }
});

// And wire it up for the initial preference too — covers the default
// ('system') on first load, before any setPreference call has happened.
syncSystemPreferenceListener();
