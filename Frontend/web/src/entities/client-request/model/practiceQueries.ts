import type { PracticeClientRequestRow } from '@books/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { usePracticeFirmId } from './side.js';
import { getPracticeClientRequestSummary, listPracticeClientRequestClients, listPracticeClientRequests, practiceClientRequestKeys } from '../../../shared/api/practice-client-requests.js';
import type { PracticeRequestListParams } from '../../../shared/api/practice-client-requests.js';

export const PRACTICE_REQUEST_PAGE_SIZE = 50;
/** The nav badge and the home card refetch this often while the tab is visible (T-1813 D1). */
export const PRACTICE_REQUEST_REFETCH_MS = 5 * 60_000;

/** Open requests across clients, offset-paged; "Load more" fetches the next page. */
export function usePracticeClientRequests(params: Omit<PracticeRequestListParams, 'page' | 'pageSize'>, options: { enabled?: boolean } = {}) {
  const firmId = usePracticeFirmId();
  const query = useInfiniteQuery({
    queryKey: practiceClientRequestKeys.list(firmId ?? '', params),
    queryFn: ({ pageParam, signal }) => listPracticeClientRequests(firmId as string, { ...params, page: pageParam, pageSize: PRACTICE_REQUEST_PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: (options.enabled ?? true) && firmId !== null,
    staleTime: 0,
    retry: false,
  });
  const rows = useMemo<PracticeClientRequestRow[]>(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);
  const total = query.data?.pages[0]?.total ?? 0;
  return { ...query, rows, total, firmId };
}

/** The four counts for the stat cards, the nav badge and the practice home card. */
export function usePracticeClientRequestSummary(options: { enabled?: boolean; poll?: boolean } = {}) {
  const firmId = usePracticeFirmId();
  return useQuery({
    queryKey: practiceClientRequestKeys.summary(firmId ?? ''),
    queryFn: ({ signal }) => getPracticeClientRequestSummary(firmId as string, signal),
    enabled: (options.enabled ?? true) && firmId !== null,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    ...(options.poll ? { refetchInterval: PRACTICE_REQUEST_REFETCH_MS, refetchIntervalInBackground: false } : {}),
    retry: false,
  });
}

/** Clients with at least one open request (the list's client facet). */
export function usePracticeClientRequestClients(options: { enabled?: boolean } = {}) {
  const firmId = usePracticeFirmId();
  return useQuery({
    queryKey: practiceClientRequestKeys.clients(firmId ?? ''),
    queryFn: ({ signal }) => listPracticeClientRequestClients(firmId as string, signal),
    enabled: (options.enabled ?? true) && firmId !== null,
    staleTime: 10_000,
    retry: false,
  });
}
