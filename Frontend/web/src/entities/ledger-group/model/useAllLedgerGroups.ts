import type { LedgerGroupResponse } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import { companyKeyFor, fetchAllMasterPages, mastersKeys } from '../../../shared/api/masters.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

export interface UseAllLedgerGroupsResult {
  groups: LedgerGroupResponse[];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
  /** True once the 10-page cap was hit before `totalPages` — the caller shows a subtle info `Alert` (T-0311 WP-E1: "Name resolution without new endpoints"). */
  truncated: boolean;
}

/**
 * Pages through every ledger group (`status=all&pageSize=200`, capped at 10
 * pages) for the tree view, the ledger-group parent `Combobox`, and the
 * ledger list/form's "Group" name resolution — all three need the *whole*
 * set, not one page of it.
 */
export function useAllLedgerGroups(companyId?: string): UseAllLedgerGroupsResult {
  const sessionKey = useSessionStore((state) => companyKeyFor(state.activeCompanyId));
  // A per-request company (the practice review screen, T-1102 D2) gets its own cache entry.
  const companyKey = companyId ?? sessionKey;
  const query = useQuery({
    queryKey: mastersKeys.allOf(companyKey, 'ledger-groups'),
    queryFn: async () => {
      const result = await fetchAllMasterPages('ledger-groups', { status: 'all', pageSize: 200 }, 10, companyId);
      if (result.truncated) {
        console.warn(
          'useAllLedgerGroups: hit the 10-page cap before the server\'s totalPages — some ledger groups are missing from name resolution.',
        );
      }
      return result;
    },
  });

  return {
    groups: query.data?.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: () => void query.refetch(),
    truncated: query.data?.truncated ?? false,
  };
}
