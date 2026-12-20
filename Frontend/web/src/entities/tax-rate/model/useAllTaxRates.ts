import type { TaxRateResponse } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import { companyKeyFor, fetchAllMasterPages, mastersKeys } from '../../../shared/api/masters.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

export interface UseAllTaxRatesResult {
  taxRates: TaxRateResponse[];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
  /** True once the 10-page cap was hit before `totalPages` — the caller shows a subtle info `Alert` (T-0311 WP-E2, same pattern as `useAllLedgerGroups`). */
  truncated: boolean;
}

/**
 * Pages through every tax rate (`status=all&pageSize=200`, capped at 10
 * pages) — used by the Items/HSN `taxRateId` picker (filtered to active
 * within the form) and by both entities' list columns to resolve a stored
 * `taxRateId` to its rate client-side ("Name resolution without new
 * endpoints", T-0311 WP-E2).
 */
export function useAllTaxRates(): UseAllTaxRatesResult {
  const companyKey = useSessionStore((state) => companyKeyFor(state.activeCompanyId));
  const query = useQuery({
    queryKey: mastersKeys.allOf(companyKey, 'tax-rates'),
    queryFn: async () => {
      const result = await fetchAllMasterPages('tax-rates', { status: 'all', pageSize: 200 }, 10);
      if (result.truncated) {
        console.warn(
          "useAllTaxRates: hit the 10-page cap before the server's totalPages — some tax rates are missing from name resolution.",
        );
      }
      return result;
    },
  });

  return {
    taxRates: query.data?.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: () => void query.refetch(),
    truncated: query.data?.truncated ?? false,
  };
}
