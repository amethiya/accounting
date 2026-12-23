import type { ClientFeeListQuery } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import { listClientFees } from '../../shared/api/billing.js';
import { salesKeys } from '../../shared/api/sales.js';
import { useCompanyKey } from '../../shared/hooks/useCompanyKey.js';

/** Under the sales keys on purpose: posting, voiding or discarding an invoice changes what still waits here. */
export function useClientFees(query: ClientFeeListQuery) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: [...salesKeys.company(companyKey), 'client-fees', query],
    queryFn: ({ signal }) => listClientFees(query, signal),
    placeholderData: (previous) => previous,
  });
}

/** Whether the acting company is a partner's own company. False until the server says so, and when it can't be asked. */
export function useIsHouseCompany(): boolean {
  const companyKey = useCompanyKey();
  return (
    useQuery({
      queryKey: ['billing', companyKey, 'is-house-company'],
      queryFn: ({ signal }) => listClientFees({ status: 'waiting', page: 1, pageSize: 1 }, signal),
      staleTime: 5 * 60_000,
      retry: false,
    }).data?.isHouseCompany === true
  );
}
