import type { AccessListQuery, EngagementListQuery } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import { listCompanyAccess, listEngagements } from '../../../shared/api/practice.js';

/**
 * A practice's clients, server-paged (T-0603 D5). The key starts with `practice` and carries
 * the firm, so a switch to another firm can never show these rows (`QueryProvider` also drops
 * the prefix on every context change).
 */
export function useEngagements(firmId: string | null, query: Partial<EngagementListQuery>) {
  return useQuery({
    queryKey: ['practice', 'clients', firmId, query] as const,
    queryFn: ({ signal }) => listEngagements(firmId ?? '', query, signal),
    enabled: firmId !== null,
    // Keep the old rows while a new search loads, but only for the SAME firm.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[2] === firmId ? previous : undefined),
  });
}

/** Who can reach one company (client side). Key prefix `access`. */
export function useCompanyAccess(companyId: string | null, query: Partial<AccessListQuery>) {
  return useQuery({
    queryKey: ['access', companyId, query] as const,
    queryFn: ({ signal }) => listCompanyAccess(companyId ?? '', query, signal),
    enabled: companyId !== null,
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === companyId ? previous : undefined),
    // The page answers a 403 itself; no point retrying it.
    retry: false,
  });
}
