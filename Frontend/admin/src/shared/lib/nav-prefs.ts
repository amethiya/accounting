/**
 * Per-browser sidebar preferences (T-4005 D2). Convenience only: every read and write is wrapped, so
 * blocked or cleared storage falls back to the defaults and never throws.
 */
export const NAV_EXPANDED_KEY = 'books-admin:nav:expanded:v1';
export const NAV_COLLAPSED_KEY = 'books-admin:nav:collapsed:v1';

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
