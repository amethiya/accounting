import { useCallback, useSyncExternalStore } from 'react';

/**
 * Per-browser column visibility for a DataTable (Q-UX-07 A). Stores the HIDDEN column ids under
 * `books:table:<tableId>:columns:v1`, so a column added later defaults to visible. Every storage
 * access is guarded: a blocked or throwing `localStorage` leaves all columns visible and never
 * surfaces an error. The in-memory cache keeps the table and a separate chooser in sync.
 */
const EMPTY: readonly string[] = Object.freeze([]);
const cache = new Map<string, readonly string[]>();
const listeners = new Map<string, Set<() => void>>();

export function columnPrefsKey(tableId: string): string {
  return `books:table:${tableId}:columns:v1`;
}

function read(tableId: string): readonly string[] {
  const hit = cache.get(tableId);
  if (hit) return hit;
  let value: readonly string[] = EMPTY;
  try {
    const raw = window.localStorage.getItem(columnPrefsKey(tableId));
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const ids = parsed.filter((x): x is string => typeof x === 'string');
        if (ids.length) value = Object.freeze(ids);
      }
    }
  } catch {
    value = EMPTY;
  }
  cache.set(tableId, value);
  return value;
}

function write(tableId: string, ids: readonly string[]): void {
  const next = ids.length ? Object.freeze([...ids]) : EMPTY;
  cache.set(tableId, next);
  try {
    if (next.length) window.localStorage.setItem(columnPrefsKey(tableId), JSON.stringify(next));
    else window.localStorage.removeItem(columnPrefsKey(tableId));
  } catch {
    // Storage unavailable: the choice lasts for this session only.
  }
  listeners.get(tableId)?.forEach((fn) => fn());
}

function subscribe(tableId: string, fn: () => void): () => void {
  let set = listeners.get(tableId);
  if (!set) {
    set = new Set();
    listeners.set(tableId, set);
  }
  set.add(fn);
  return () => {
    set.delete(fn);
  };
}

export interface ColumnPrefs {
  hidden: readonly string[];
  setHidden: (ids: readonly string[]) => void;
  reset: () => void;
}

/** Hidden column ids for `tableId` (always empty without one). */
export function useColumnPrefs(tableId: string | undefined): ColumnPrefs {
  const hidden = useSyncExternalStore(
    useCallback((fn) => (tableId ? subscribe(tableId, fn) : () => {}), [tableId]),
    () => (tableId ? read(tableId) : EMPTY),
    () => EMPTY,
  );
  const setHidden = useCallback(
    (ids: readonly string[]) => {
      if (tableId) write(tableId, ids);
    },
    [tableId],
  );
  const reset = useCallback(() => {
    if (tableId) write(tableId, EMPTY);
  }, [tableId]);
  return { hidden, setHidden, reset };
}
