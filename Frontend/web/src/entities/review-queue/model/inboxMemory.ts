/**
 * What the inbox remembers across a visit to the review screen (T-1102 D7: "Esc back to the inbox
 * with scroll and selection restored"). Kept in `sessionStorage`, which may be unavailable or throw
 * (private windows, blocked storage), so every access is guarded and the inbox works without it.
 * Never read by anything but the inbox itself.
 */

const KEY = 'booksERP.reviewInbox.v1';

interface Memory {
  /** The filter query string this memory belongs to; a different view starts fresh. */
  view: string;
  scrollY: number;
  selected: string[];
  /** The row that had the keyboard cursor. */
  cursorId: string | null;
}

export function saveInboxMemory(memory: Memory): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Storage unavailable: nothing is restored, nothing breaks.
  }
}

export function readInboxMemory(view: string): Memory | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Memory>;
    if (parsed.view !== view || typeof parsed.scrollY !== 'number' || !Array.isArray(parsed.selected)) return null;
    return {
      view,
      scrollY: parsed.scrollY,
      selected: parsed.selected.filter((x): x is string => typeof x === 'string'),
      cursorId: typeof parsed.cursorId === 'string' ? parsed.cursorId : null,
    };
  } catch {
    return null;
  }
}

export function clearInboxMemory(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
