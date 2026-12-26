import type { CompanyFeatureKey } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import { getDocumentDefaults, getSettings, settingsKeys } from '../../../shared/api/settings.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

/**
 * All sections of the company's settings (`settings.view`). Never served stale: every screen
 * mount re-reads, because each save sends the `version` it last saw (T-0903 D2).
 */
export function useCompanySettings() {
  const companyKey = useCompanyKey();
  const allowed = usePermission('settings.view');
  return useQuery({
    queryKey: settingsKeys.main(companyKey),
    queryFn: ({ signal }) => getSettings(signal),
    enabled: allowed && companyKey !== '',
    staleTime: 0,
  });
}

/**
 * What a document form needs and nothing more (`company.view`, which every company role holds),
 * so document entry never depends on settings access. Document forms (M5+) read this hook (D8).
 */
export function useDocumentDefaults(enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('company.view');
  return useQuery({
    queryKey: settingsKeys.documentDefaults(companyKey),
    queryFn: ({ signal }) => getDocumentDefaults(signal),
    enabled: enabled && allowed && companyKey !== '',
    staleTime: 60_000,
  });
}

/** Whether the company has switched a feature on. "Not yet" and "may not see" count as off. */
export function useFeatureOn(key: CompanyFeatureKey): boolean {
  return useDocumentDefaults().data?.features.find((f) => f.key === key)?.enabled === true;
}
