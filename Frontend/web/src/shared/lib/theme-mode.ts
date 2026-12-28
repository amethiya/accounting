import { z } from 'zod';

/**
 * The only module besides `shared/api/tokens.ts` that touches `localStorage` in this
 * app (T-0208's `tokens.ts` is the other one — see its doc comment for why). Theme
 * preference is *independent of session state*: it must survive logout, unlike
 * `tokens.ts`'s key which is cleared by `signOut()` — so this file never imports
 * from, or is imported by, the session store (T-0311 §Theme-mode mechanics).
 */

export type ThemeModePreference = 'light' | 'dark' | 'system';
export type ResolvedThemeMode = 'light' | 'dark';

/**
 * This exact string is duplicated in `index.html`'s pre-paint inline script, which
 * cannot import TypeScript. `theme-mode.inlineScript.test.ts` asserts the two stay
 * equal — if you change this constant, update `index.html` too.
 */
export const THEME_MODE_STORAGE_KEY = 'booksERP.web.themeMode';

const preferenceSchema = z.enum(['light', 'dark', 'system']);

/** Read the stored preference. Absent, corrupt, or hand-edited storage all collapse
 * to `'light'`, the look the app ships with — never a thrown error. Dark, or following
 * the computer (`'system'`), is something a person chooses in the profile menu. */
export function readPreference(): ThemeModePreference {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(THEME_MODE_STORAGE_KEY);
  } catch {
    return 'light';
  }
  const parsed = preferenceSchema.safeParse(raw);
  return parsed.success ? parsed.data : 'light';
}

/** Persist a preference. Never throws — a storage failure (private mode, quota) just
 * means the choice won't survive a reload; the in-memory store still applies it. */
export function writePreference(preference: ThemeModePreference): void {
  try {
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, preference);
  } catch {
    // Intentionally swallowed — see doc comment above.
  }
}

function prefersDarkSystem(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    // matchMedia unavailable (older browser, non-browser test runner) — fall back
    // to light rather than throwing.
    return false;
  }
}

/** Resolve a preference to the concrete mode that should actually render. `'system'`
 * reads the OS setting live; `'light'`/`'dark'` pass straight through. */
export function resolveMode(preference: ThemeModePreference): ResolvedThemeMode {
  if (preference === 'system') {
    return prefersDarkSystem() ? 'dark' : 'light';
  }
  return preference;
}

/** Set `data-theme` and `color-scheme` on the document root — the one place both the
 * pre-paint inline script (its own duplicated copy of this logic) and this module's
 * runtime updates converge on, so a switch never disagrees with the CSS that already
 * applied before first paint. */
export function applyMode(mode: ResolvedThemeMode, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
}
