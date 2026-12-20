import { useQueryClient } from '@tanstack/react-query';

import { useCompanyKey } from './useCompanyKey.js';
import { accountingKeys } from '../api/accounting.js';

/**
 * Every accounting write invalidates the whole `['accounting', companyKey]` subtree (T-0805):
 * one voucher write changes the lists, the day book, the statements and the trial balance
 * together, and precise invalidation is where stale numbers come from.
 */
export function useInvalidateAccounting(): () => Promise<void> {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return () => queryClient.invalidateQueries({ queryKey: accountingKeys.all(companyKey) });
}
