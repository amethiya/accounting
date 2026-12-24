import type { ClientRequestSummaryView } from '@books/shared';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { clientRequestKeys, getClientHome, getClientRequest, getClientRequestCounts, listClientRequests } from '../../../shared/api/client-requests.js';
import type { ClientRequestListParams } from '../../../shared/api/client-requests.js';
import { companyKeyFor } from '../../../shared/api/masters.js';
import { practiceClientRequestKeys } from '../../../shared/api/practice-client-requests.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

export const CLIENT_REQUEST_PAGE_SIZE = 50;
/** The nav count refetches this often while the tab is visible (T-1811 D1). */
export const CLIENT_REQUEST_COUNT_REFETCH_MS = 5 * 60_000;

/** The company a call belongs to: the pinned one when given (T-1813), otherwise the session's acting company. */
function useRequestCompany(companyId: string | undefined): { companyKey: string; enabled: boolean } {
  const sessionKey = useCompanyKey();
  const acting = useSessionStore((state) => {
    const context = state.actingContext ?? state.resolvedContext;
    return context?.kind === 'company' ? context.companyId : null;
  });
  return useMemo(
    () => (companyId ? { companyKey: companyKeyFor(companyId), enabled: true } : { companyKey: sessionKey, enabled: acting !== null && sessionKey !== '' }),
    [companyId, sessionKey, acting],
  );
}

/** The company's requests, offset-paged; "Load more" fetches the next page. */
export function useClientRequests(params: Omit<ClientRequestListParams, 'page' | 'pageSize'>, options: { enabled?: boolean; companyId?: string } = {}) {
  const { companyKey, enabled } = useRequestCompany(options.companyId);
  const query = useInfiniteQuery({
    queryKey: clientRequestKeys.list(companyKey, params),
    queryFn: ({ pageParam, signal }) => listClientRequests({ ...params, page: pageParam, pageSize: CLIENT_REQUEST_PAGE_SIZE }, signal, options.companyId),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: (options.enabled ?? true) && enabled,
    staleTime: 0,
    retry: false,
  });
  const rows = useMemo<ClientRequestSummaryView[]>(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);
  const total = query.data?.pages[0]?.total ?? 0;
  return { ...query, rows, total };
}

/** The four counts. `refetchOnWindowFocus` plus a slow interval keep the nav badge honest (D1). */
export function useClientRequestCounts(options: { enabled?: boolean; companyId?: string; poll?: boolean } = {}) {
  const { companyKey, enabled } = useRequestCompany(options.companyId);
  return useQuery({
    queryKey: clientRequestKeys.counts(companyKey),
    queryFn: ({ signal }) => getClientRequestCounts(signal, options.companyId),
    enabled: (options.enabled ?? true) && enabled,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    ...(options.poll ? { refetchInterval: CLIENT_REQUEST_COUNT_REFETCH_MS, refetchIntervalInBackground: false } : {}),
    retry: false,
  });
}

/** One request with its conversation and what the caller may do. Never served stale: anyone may have replied. */
export function useClientRequest(id: string | null, companyId?: string) {
  const { companyKey, enabled } = useRequestCompany(companyId);
  return useQuery({
    queryKey: clientRequestKeys.detail(companyKey, id ?? ''),
    queryFn: ({ signal }) => getClientRequest(id as string, signal, companyId),
    enabled: id !== null && enabled,
    staleTime: 0,
    retry: false,
  });
}

/** Drops every request read of this company, so the list, the counts and the open request refetch together. */
export function useInvalidateClientRequests(companyId?: string): () => Promise<void> {
  const queryClient = useQueryClient();
  const { companyKey } = useRequestCompany(companyId);
  // The practice's cross-client reads (T-1813) hold the same requests, so they refetch with the company's own reads.
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: clientRequestKeys.company(companyKey) }),
      queryClient.invalidateQueries({ queryKey: practiceClientRequestKeys.all }),
    ]);
  }, [queryClient, companyKey]);
}

/**
 * Who the viewer is talking to (T-1812 D1): the company name and its managing firm, from the client-home context.
 * Unknown while loading or on error, which callers treat fail-closed (no firm, so no client-side ask).
 */
export function useClientContext(options: { enabled?: boolean; companyId?: string } = {}) {
  const { companyKey, enabled } = useRequestCompany(options.companyId);
  const query = useQuery({
    queryKey: clientRequestKeys.context(companyKey),
    queryFn: ({ signal }) => getClientHome(signal, options.companyId),
    enabled: (options.enabled ?? true) && enabled,
    staleTime: 60_000,
    retry: false,
    select: (home) => home.context,
  });
  return { context: query.data ?? null, isLoading: query.isLoading };
}

/**
 * The whole client home (T-1814): context, submissions, requests and activity in one read (T-1804 #1). It shares the
 * cache entry of `useClientContext`, so the home and the ask-your-accountant entry points never fetch twice. Refetches on
 * window focus; a failure surfaces to the caller, which degrades per card and never invents a number.
 */
export function useClientHomeQuery(options: { enabled?: boolean } = {}) {
  const { companyKey, enabled } = useRequestCompany(undefined);
  return useQuery({
    queryKey: clientRequestKeys.context(companyKey),
    queryFn: ({ signal }) => getClientHome(signal),
    enabled: (options.enabled ?? true) && enabled,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}
