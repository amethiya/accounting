import { isPeriodAllowed } from '@books/shared';
import type { GstReturnFrequency } from '@books/shared';
import { useCallback, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import { defaultPeriod, readRememberedPeriod, rememberPeriod } from './period.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { todayIso } from '../../../shared/lib/dates.js';

/**
 * The period every GST page works on (T-1911 D2). It lives in the URL (`?period=2026-09` or `2026-Q2`); with none in the URL
 * it comes from what this company last used (only while the filing frequency is unchanged) or the default for the frequency,
 * and is written back to the URL. Returns `null` until the frequency is known.
 */
export function useGstPeriod(frequency: GstReturnFrequency | undefined) {
  const [params, setParams] = useSearchParams();
  const companyKey = useCompanyKey();
  const today = todayIso();
  const raw = params.get('period');
  const fromUrl = raw !== null && isPeriodAllowed(raw, today) ? raw : null;

  const fallback = useMemo(
    () => (frequency ? (readRememberedPeriod(companyKey, frequency, today) ?? defaultPeriod(frequency, today)) : null),
    [companyKey, frequency, today],
  );
  const period = fromUrl ?? fallback;

  const setPeriod = useCallback(
    (next: string, replace = false) => {
      setParams(
        (current) => {
          const out = new URLSearchParams(current);
          out.set('period', next);
          return out;
        },
        { replace },
      );
    },
    [setParams],
  );

  useEffect(() => {
    if (fromUrl === null && fallback !== null) setPeriod(fallback, true);
  }, [fromUrl, fallback, setPeriod]);

  useEffect(() => {
    if (fromUrl !== null && frequency) rememberPeriod(companyKey, fromUrl, frequency);
  }, [fromUrl, frequency, companyKey]);

  return { period, setPeriod: (next: string) => setPeriod(next) };
}
