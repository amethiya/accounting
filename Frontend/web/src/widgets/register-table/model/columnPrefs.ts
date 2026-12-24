import { useCallback, useState } from 'react';

const PREFIX = 'books.register.hiddenColumns.';

function read(report: string): string[] {
  try {
    const raw = window.localStorage.getItem(PREFIX + report);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function write(report: string, hidden: string[]): void {
  try {
    if (hidden.length === 0) window.localStorage.removeItem(PREFIX + report);
    else window.localStorage.setItem(PREFIX + report, JSON.stringify(hidden));
  } catch {
    // storage blocked: the choice lasts for this visit only
  }
}

/** The optional columns a user hid on one register, remembered per report in this browser (T-1723 D2). Fail-open on storage errors. */
export function useHiddenColumns(report: string) {
  const [hidden, setHiddenState] = useState<string[]>(() => read(report));
  const setHidden = useCallback(
    (next: string[]) => {
      setHiddenState(next);
      write(report, next);
    },
    [report],
  );
  return { hidden, setHidden };
}
