import { useQuery } from '@tanstack/react-query';

import { accountingKeys, getAccountingSettings, listFinancialYears } from '../../../shared/api/accounting.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** Books start, period lock, FY start month and the current financial year of the active company. */
export function useAccountingSettings() {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: accountingKeys.settings(companyKey),
    queryFn: getAccountingSettings,
  });
}

/** The company's financial years, newest first. */
export function useFinancialYears() {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: accountingKeys.years(companyKey),
    queryFn: listFinancialYears,
  });
}
