import { useQueryClient } from '@tanstack/react-query';

import { useCompanyKey } from './useCompanyKey.js';
import { statementKeys } from '../api/statement.js';

/**
 * Every statement mutation invalidates the whole `['statement', companyKey]`
 * subtree (T-0411): one assign changes txn lists, party counts, upload counts
 * and the summary together, and precise invalidation is where stale counts
 * come from.
 */
export function useInvalidateStatement(): () => Promise<void> {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return () => queryClient.invalidateQueries({ queryKey: statementKeys.all(companyKey) });
}
