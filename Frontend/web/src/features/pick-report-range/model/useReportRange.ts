import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import { presetRange } from './presets.js';
import type { DateRange, RangePreset } from './presets.js';
import { isIsoDate, todayIso } from '../../../shared/lib/dates.js';

/**
 * The report's date range lives in the URL (`dateFrom`, `dateTo`; T-0806 D1) so a drill-down
 * link and the browser's Back button reproduce the exact view. A missing or invalid value
 * falls back to the default preset; the range is never held only in component state.
 */
export function useReportRange(defaultPreset: RangePreset, startMonth: number) {
  const [params, setParams] = useSearchParams();
  const today = todayIso();

  const range = useMemo<DateRange>(() => {
    const fallback = presetRange(defaultPreset, today, startMonth);
    const from = params.get('dateFrom');
    const to = params.get('dateTo');
    return { dateFrom: isIsoDate(from) ? from : fallback.dateFrom, dateTo: isIsoDate(to) ? to : fallback.dateTo };
  }, [params, defaultPreset, today, startMonth]);

  const setRange = useCallback(
    (next: DateRange) => {
      setParams(
        (prev) => {
          const out = new URLSearchParams(prev);
          out.set('dateFrom', next.dateFrom);
          out.set('dateTo', next.dateTo);
          out.delete('page');
          return out;
        },
        { replace: false },
      );
    },
    [setParams],
  );

  return { range, setRange, today };
}
