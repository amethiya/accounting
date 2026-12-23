import { PROFIT_FIGURE_KEYS } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { accountingKeys, getCarryForward, getYearEndOverview } from '../../../shared/api/accounting.js';
import { reportKeys } from '../../../shared/api/reports.js';
import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** What closing one year needs and will do (T-2001 #1). Runs every module's check, so it is always read fresh. */
export function useYearEndOverview(financialYearId: string, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: accountingKeys.yearEnd(companyKey, financialYearId),
    queryFn: () => getYearEndOverview(financialYearId),
    enabled: enabled && financialYearId !== '',
    staleTime: 0,
    retry: false,
  });
}

/** A closed year's closing balances against the next year's opening ones. The server needs the profit-figure keys. */
export function useCarryForward(financialYearId: string, enabled = true) {
  const companyKey = useCompanyKey();
  const canSeeProfit = useAllPermissions(PROFIT_FIGURE_KEYS);
  return useQuery({
    queryKey: accountingKeys.carryForward(companyKey, financialYearId),
    queryFn: () => getCarryForward(financialYearId),
    enabled: enabled && canSeeProfit,
    staleTime: 0,
    retry: false,
  });
}

/** Closing or reopening a year changes the books and every report built on them. */
export function useInvalidateYearEnd(): () => Promise<void> {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: accountingKeys.all(companyKey) }),
      queryClient.invalidateQueries({ queryKey: reportKeys.all(companyKey) }),
    ]);
  };
}
