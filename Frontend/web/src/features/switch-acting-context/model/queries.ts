import type { MyScopeEntry } from '@books/shared';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { usualPeriod } from '../../../entities/customer-paper/index.js';
import { listPortalCustomers } from '../../../shared/api/customerPortal.js';
import { discoverCompanies, getCompanyWithVia, listMyScopes } from '../../../shared/api/practice.js';

/** Rows per page of the switcher's company list (T-0603 D5). */
export const SWITCHER_PAGE_SIZE = 20;

/**
 * Every key starts with `switcher`: `QueryProvider` drops them on a context switch, because the
 * `via` labels depend on who is asking (T-0603 D3).
 */
export const switcherKeys = {
  scopes: ['switcher', 'scopes'] as const,
  company: (id: string) => ['switcher', 'company', id] as const,
  newPapers: (firmId: string) => ['switcher', 'new-papers', firmId] as const,
  companies: (search: string) => ['switcher', 'companies', search] as const,
};

export interface PracticeScope extends MyScopeEntry {
  scopeType: 'ca_firm' | 'partner' | 'platform';
}

function isPracticeScope(entry: MyScopeEntry): entry is PracticeScope {
  return entry.scopeType !== 'company';
}

/** The caller's non-company assignments (their CA firm, partner, platform), named. */
export function useMyScopes() {
  return useQuery({
    queryKey: switcherKeys.scopes,
    queryFn: ({ signal }) => listMyScopes({ pageSize: 50 }, signal),
    select: (page) => page.data.filter(isPracticeScope),
    staleTime: 60_000,
  });
}

/** The current company's name for the trigger, fetched by id so it works after a reload with 1,000 companies. */
export function useCompanyName(companyId: string | null) {
  return useQuery({
    queryKey: switcherKeys.company(companyId ?? ''),
    queryFn: ({ signal }) => getCompanyWithVia(companyId ?? '', signal),
    enabled: companyId !== null,
    staleTime: 60_000,
    select: (company) => company.name,
  });
}

/**
 * Server-side search and "Load more" over `GET /companies` (`search`, `page`, `pageSize=20`).
 * Only runs while the list is open, and refetches each time it opens so a staff assignment or a
 * revoked engagement shows without a reload.
 */
export function useCompanySearch(search: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: switcherKeys.companies(search),
    queryFn: ({ pageParam, signal }) =>
      discoverCompanies({ page: pageParam, pageSize: SWITCHER_PAGE_SIZE, ...(search ? { search } : {}) }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled,
    placeholderData: keepPreviousData,
    refetchOnMount: 'always',
    staleTime: 0,
  });
}

/** The firm's customers with the most new papers waiting. A role that may not see papers simply gets no such group. */
export function useCustomersWithNewPapers(firmId: string | null, count: number, enabled: boolean) {
  return useQuery({
    queryKey: switcherKeys.newPapers(firmId ?? ''),
    queryFn: ({ signal }) => listPortalCustomers(firmId ?? '', { period: usualPeriod(), show: 'new_papers', sort: 'most_new', pageSize: count }, signal),
    enabled: enabled && firmId !== null,
    retry: false,
    staleTime: 30_000,
  });
}
