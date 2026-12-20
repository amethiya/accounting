import type { ResolvedThemeMode, ThemeModePreference } from '../lib/theme-mode.js';
import { useThemeModeStore } from '../model/theme-mode.store.js';

export interface UseThemeModeResult {
  /** What the user chose: `'light' | 'dark' | 'system'`. */
  preference: ThemeModePreference;
  /** What is actually rendered right now — `'system'` resolved against the OS. */
  resolved: ResolvedThemeMode;
  setPreference: (preference: ThemeModePreference) => void;
}

/** Selector hook for the active theme-mode preference (T-0311 D1). Re-renders only
 * when `preference` or `resolved` actually changes. */
export function useThemeMode(): UseThemeModeResult {
  const preference = useThemeModeStore((state) => state.preference);
  const resolved = useThemeModeStore((state) => state.resolved);
  const setPreference = useThemeModeStore((state) => state.setPreference);
  return { preference, resolved, setPreference };
}
