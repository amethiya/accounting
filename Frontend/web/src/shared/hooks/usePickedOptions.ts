import { useCallback, useState } from 'react';

/**
 * Remembers the full record behind an id chosen in a picker that searches the server, so a filter that keeps only
 * the id can still show its name. After a reload the id is known and the record is not: `fallback` stands in for it.
 */
export function usePickedOptions<T extends { id: string }>(fallback: (id: string) => T) {
  const [seen, setSeen] = useState<Readonly<Record<string, T>>>({});
  const remember = useCallback((option: T | null) => {
    if (option) setSeen((now) => ({ ...now, [option.id]: option }));
  }, []);
  const find = (id: string | null | undefined): T | null => (id ? (seen[id] ?? fallback(id)) : null);
  return { find, remember };
}
