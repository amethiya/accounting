import { useGstReadiness, useGstSettings } from './queries.js';
import { useGstPeriod } from './useGstPeriod.js';

/**
 * What every period-based GST page needs before it can show data: the filing frequency (for the default period), the period
 * in the URL, and the readiness read that also tells whether the company has a GSTIN (an unregistered company has no working).
 */
export function useGstPage() {
  const settings = useGstSettings();
  const { period, setPeriod } = useGstPeriod(settings.data?.returnFrequency);
  const readiness = useGstReadiness(period);
  return {
    settings,
    period,
    setPeriod,
    readiness,
    registered: readiness.data?.registered === true,
    notRegistered: readiness.data?.registered === false,
  };
}
