export interface SortState {
  key: string;
  dir: 'asc' | 'desc';
}

/** A click goes from unsorted to A to Z, then Z to A, then back to unsorted. */
export function nextSort(current: SortState | null | undefined, key: string): SortState | null {
  if (current?.key !== key) return { key, dir: 'asc' };
  return current.dir === 'asc' ? { key, dir: 'desc' } : null;
}
