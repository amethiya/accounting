import type { OutstandingSide } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import { keepPreviousAccountingData } from '../../../shared/api/accounting.js';
import {
  getDueDates,
  getOutstandingBills,
  getOutstandingParties,
  outstandingKeys,
} from '../../../shared/api/outstandingReports.js';
import type { DueDatesParams, OutstandingParams } from '../../../shared/api/outstandingReports.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** Party-wise outstanding of one side (T-1710 #1/#2, `view=party`). */
export function useOutstandingParties(side: OutstandingSide, params: OutstandingParams, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: outstandingKeys.list(companyKey, side, { view: 'party', ...params }),
    queryFn: () => getOutstandingParties(side, params),
    enabled,
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}

/** Bill-wise outstanding of one side (`view=bill`). */
export function useOutstandingBills(side: OutstandingSide, params: OutstandingParams, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: outstandingKeys.list(companyKey, side, { view: 'bill', ...params }),
    queryFn: () => getOutstandingBills(side, params),
    enabled,
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}

/** Due-date list (T-1710 #3). `enabled` is false for a window the server would refuse (longer than 92 days or reversed). */
export function useDueDates(params: DueDatesParams, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: outstandingKeys.dueDates(companyKey, params),
    queryFn: () => getDueDates(params),
    enabled,
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}
