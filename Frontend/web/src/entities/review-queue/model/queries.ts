import type { QueueItemView, QueueState } from '@books/shared';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import type { QueueSort, QueueViewState } from './filter.js';
import { toQueueFilters } from './filter.js';
import { effectiveSort } from './filter.js';
import type { QueueFilters } from '../../../shared/api/practiceReview.js';
import {
  getFirmReviewSettings,
  getReviewQueueSummary,
  listReviewQueue,
  listReviewQueueClients,
  practiceReviewKeys,
} from '../../../shared/api/practiceReview.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

export const QUEUE_PAGE_SIZE = 50;
/** The nav badge and the header refetch this often while the page is visible (T-1102 D1). */
export const QUEUE_REFETCH_MS = 60_000;

/**
 * The firm the practice session is acting as, from the tenant context (HANDOFF section 9.8).
 * Null in company mode or while no firm is selected: every queue query is disabled then.
 */
export function useFirmId(): string | null {
  return useSessionStore((state) => {
    const context = state.actingContext ?? state.resolvedContext;
    return context?.kind === 'scope' && context.scopeType === 'ca_firm' ? context.scopeId : null;
  });
}

function listKey(firmId: string, state: QueueViewState) {
  const sort: QueueSort = effectiveSort(state);
  return practiceReviewKeys.list(firmId, { state: state.tab, ...toQueueFilters(state), sort: `${sort.key}:${sort.dir}` });
}

/**
 * The queue, keyset-paged (T-1101 D3): "Load more" fetches the next cursor. The review screen
 * reads the SAME query, so its j/k follows the inbox's loaded window and filtered order.
 */
export function useReviewQueue(state: QueueViewState) {
  const firmId = useFirmId();
  const sort = effectiveSort(state);
  const filters = toQueueFilters(state);
  const query = useInfiniteQuery({
    queryKey: listKey(firmId ?? '', state),
    queryFn: ({ pageParam, signal }) =>
      listReviewQueue(
        firmId as string,
        { state: state.tab, ...filters, sort: `${sort.key}:${sort.dir}`, ...(pageParam ? { cursor: pageParam } : {}), limit: QUEUE_PAGE_SIZE },
        signal,
      ),
    initialPageParam: '' as string,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: firmId !== null,
    staleTime: 15_000,
    retry: false,
  });
  const rows = useMemo<QueueItemView[]>(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);
  return { ...query, rows, firmId };
}

/** Counts for the header strip; the same filters as the list, minus tab and sort. */
export function useReviewQueueSummary(state: QueueViewState, refetchMs: number | false = QUEUE_REFETCH_MS) {
  const firmId = useFirmId();
  const filters = toQueueFilters(state);
  return useQuery({
    queryKey: practiceReviewKeys.summary(firmId ?? '', filters),
    queryFn: ({ signal }) => getReviewQueueSummary(firmId as string, filters, signal),
    enabled: firmId !== null,
    staleTime: 10_000,
    refetchInterval: refetchMs,
    refetchIntervalInBackground: false,
    retry: false,
  });
}

/** The unfiltered waiting count for the nav badge (D1), refetched every 60 s while the tab is visible. */
export function useSubmittedCount(enabled: boolean): number | null {
  const firmId = useFirmId();
  const query = useQuery({
    queryKey: practiceReviewKeys.summary(firmId ?? '', NO_FILTERS),
    queryFn: ({ signal }) => getReviewQueueSummary(firmId as string, NO_FILTERS, signal),
    enabled: enabled && firmId !== null,
    staleTime: 10_000,
    refetchInterval: QUEUE_REFETCH_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });
  return query.data?.submitted.count ?? null;
}

const NO_FILTERS: QueueFilters = { companyId: [], documentType: [] };

/** Clients with something waiting, searched on the server as the user types (never a full list). */
export function useReviewQueueClients(search: string, enabled: boolean) {
  const firmId = useFirmId();
  const term = search.trim();
  return useQuery({
    queryKey: practiceReviewKeys.clients(firmId ?? '', term),
    queryFn: ({ signal }) => listReviewQueueClients(firmId as string, { ...(term.length >= 2 ? { search: term } : {}), limit: 30 }, signal),
    enabled: enabled && firmId !== null,
    staleTime: 20_000,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

export function useFirmReviewSettings(enabled = true) {
  const firmId = useFirmId();
  return useQuery({
    queryKey: practiceReviewKeys.settings(firmId ?? ''),
    queryFn: ({ signal }) => getFirmReviewSettings(firmId as string, signal),
    enabled: enabled && firmId !== null,
    staleTime: 60_000,
    retry: false,
  });
}

/** What an action changes in the queue: drop the rows from every cached list at once and refresh the counts (D9). */
export function useQueueCache() {
  const queryClient = useQueryClient();
  const firmId = useFirmId();
  const removeRows = useCallback(
    (ids: ReadonlySet<string>) => {
      if (!firmId) return;
      queryClient.setQueriesData<{ pages: { data: QueueItemView[]; nextCursor: string | null; limit: number }[]; pageParams: unknown[] }>(
        { queryKey: practiceReviewKeys.listAll(firmId) },
        (current) =>
          current ? { ...current, pages: current.pages.map((p) => ({ ...p, data: p.data.filter((r) => !ids.has(r.id)) })) } : current,
      );
    },
    [queryClient, firmId],
  );
  const refreshCounts = useCallback(() => {
    if (!firmId) return Promise.resolve();
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: practiceReviewKeys.summaryAll(firmId) }),
      queryClient.invalidateQueries({ queryKey: [...practiceReviewKeys.firm(firmId), 'clients'] }),
    ]).then(() => undefined);
  }, [queryClient, firmId]);
  /** Marks every cached list stale without refetching now: the next time the inbox shows, it reloads. */
  const markListsStale = useCallback(() => {
    if (!firmId) return;
    void queryClient.invalidateQueries({ queryKey: practiceReviewKeys.listAll(firmId), refetchType: 'none' });
  }, [queryClient, firmId]);
  return { removeRows, refreshCounts, markListsStale };
}

export type { QueueState };
