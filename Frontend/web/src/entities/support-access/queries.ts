import { useQuery } from '@tanstack/react-query';

import { listCompanySupportAccess } from '../../shared/api/support-access.js';

/** The key starts with `access`, like the engagements on the same page, so a company switch and every change drop it. */
export function useCompanySupportAccess(companyId: string | null, show: 'open' | 'all', options: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: ['access', companyId, 'support', show] as const,
    queryFn: ({ signal }) => listCompanySupportAccess(companyId ?? '', show, signal),
    enabled: companyId !== null,
    retry: false,
    ...(options.poll ? { refetchInterval: 60_000, staleTime: 30_000 } : {}),
  });
}
