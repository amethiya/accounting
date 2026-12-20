import { useQuery } from '@tanstack/react-query';

import { getNumberSeries, settingsKeys } from '../../../shared/api/settings.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

/** Templates and per-financial-year series (`settings.view`), always re-read on mount so counters are current. */
export function useNumberSeries() {
  const companyKey = useCompanyKey();
  const allowed = usePermission('settings.view');
  return useQuery({
    queryKey: settingsKeys.numberSeries(companyKey),
    queryFn: ({ signal }) => getNumberSeries(signal),
    enabled: allowed && companyKey !== '',
    staleTime: 0,
  });
}
