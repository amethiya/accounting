/**
 * Per-browser sidebar preferences (T-4004 D4). Convenience only: every read and write is wrapped, so
 * blocked or cleared storage (private window, disabled site data) falls back to the defaults and
 * never throws.
 */
export const NAV_EXPANDED_KEY = 'books:nav:expanded:v1';
export const NAV_COLLAPSED_KEY = 'books:nav:collapsed:v1';

export function readExpandedSections(): string[] {
  try {
    const raw = window.localStorage.getItem(NAV_EXPANDED_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

export function writeExpandedSections(ids: string[]): void {
  try {
    window.localStorage.setItem(NAV_EXPANDED_KEY, JSON.stringify(ids));
  } catch {
    // Storage unavailable: the preference simply is not remembered.
  }
}

export function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(NAV_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(NAV_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // Storage unavailable: the preference simply is not remembered.
  }
}

export const TICKER_PAUSED_KEY = 'books:ticker:paused:v1';

export function readTickerPaused(): boolean {
  try {
    return window.localStorage.getItem(TICKER_PAUSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeTickerPaused(paused: boolean): void {
  try {
    window.localStorage.setItem(TICKER_PAUSED_KEY, paused ? '1' : '0');
  } catch {
    // Storage unavailable: the preference simply is not remembered.
  }
}
