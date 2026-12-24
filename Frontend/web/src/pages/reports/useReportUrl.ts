import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Reads and writes one report's filters in the URL, so a link to a report is shareable (T-1722 D1). */
export function useReportUrl() {
  const [params, setParams] = useSearchParams();

  const update = useCallback(
    (mutate: (next: URLSearchParams) => void, resetPage = true) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        mutate(next);
        if (resetPage) next.delete('page');
        return next;
      });
    },
    [setParams],
  );

  const flag = (name: string) => params.get(name) === 'true';
  const setFlag = (name: string, on: boolean) => update((next) => (on ? next.set(name, 'true') : next.delete(name)));
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const pageSize = Math.max(1, Number.parseInt(params.get('pageSize') ?? '50', 10) || 50);

  return { params, update, flag, setFlag, page, pageSize };
}
