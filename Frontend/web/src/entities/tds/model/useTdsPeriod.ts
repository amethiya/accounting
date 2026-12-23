import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import { parseTdsPeriod } from './period.js';
import type { TdsPeriod } from '../../../shared/api/tds.js';
import { todayIso } from '../../../shared/lib/dates.js';

/** The period the TDS pages work on. It lives in the URL, so it survives a reload and can be shared. */
export function useTdsPeriod(): { period: TdsPeriod; setPeriod: (next: Partial<TdsPeriod>) => void; search: string } {
  const [params, setParams] = useSearchParams();
  const today = todayIso();
  const period = useMemo(() => parseTdsPeriod(params, today), [params, today]);
  const setPeriod = useCallback(
    (next: Partial<TdsPeriod>) => {
      const p = { ...period, ...next };
      setParams({ kind: p.kind, year: String(p.taxYear), quarter: p.quarter });
    },
    [period, setParams],
  );
  return { period, setPeriod, search: `?kind=${period.kind}&year=${period.taxYear}&quarter=${period.quarter}` };
}
