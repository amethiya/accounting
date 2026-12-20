import type { QueueCompanyRef, QueueItemView, ReviewItemSummaryView, ReviewState } from '@books/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useReviewCompany } from './useReviewCompany.js';
import { listReviewComments, listReviewItems, reviewKeys } from '../../../shared/api/review.js';
import type { ReviewItemListParams } from '../../../shared/api/review.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

export const REVIEW_LIST_PAGE_SIZE = 50;
/** The nav count refetches this often while the tab is visible (the practice badge's cadence). */
export const REVIEW_COUNT_REFETCH_MS = 60_000;

/** The company the session acts as (from the tenant context, including a single-assignment user's resolved one), or null outside a company. */
export function useActingCompanyId(): string | null {
  return useSessionStore((state) => {
    const context = state.actingContext ?? state.resolvedContext;
    return context?.kind === 'company' ? context.companyId : null;
  });
}

/**
 * The company's review items, offset-paged (T-1003 D7): "Load more" fetches the next page. Used by
 * My submissions (`mine: 'submitted'`) and Approvals (`awaiting: 'me'`). Disabled outside a company.
 */
export function useReviewItems(params: Omit<ReviewItemListParams, 'page' | 'pageSize'>, enabled = true) {
  const { companyKey } = useReviewCompany();
  const companyId = useActingCompanyId();
  const query = useInfiniteQuery({
    queryKey: reviewKeys.list(companyKey, params),
    queryFn: ({ pageParam, signal }) => listReviewItems({ ...params, page: pageParam, pageSize: REVIEW_LIST_PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: enabled && companyId !== null && companyKey !== '',
    staleTime: 0,
    retry: false,
  });
  const rows = useMemo<ReviewItemSummaryView[]>(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);
  const total = query.data?.pages[0]?.total ?? 0;
  return { ...query, rows, total };
}

/** How many items match, without loading them (a one-row page's `total`). Null until known. */
export function useReviewItemCount(params: Omit<ReviewItemListParams, 'page' | 'pageSize'>, enabled = true): { count: number | null; isError: boolean } {
  const { companyKey } = useReviewCompany();
  const companyId = useActingCompanyId();
  const query = useQuery({
    queryKey: ['review', companyKey, 'count', params] as const,
    queryFn: async ({ signal }) => (await listReviewItems({ ...params, page: 1, pageSize: 1 }, signal)).total,
    enabled: enabled && companyId !== null && companyKey !== '',
    staleTime: 0,
    retry: false,
  });
  return { count: query.data ?? null, isError: query.isError };
}

/** How many documents wait for the current user to approve (the nav count). Null until known. */
export function useAwaitingMeCount(enabled: boolean): number | null {
  const { companyKey } = useReviewCompany();
  const companyId = useActingCompanyId();
  const query = useQuery({
    queryKey: ['review', companyKey, 'awaitingCount'] as const,
    queryFn: async ({ signal }) => (await listReviewItems({ awaiting: 'me', state: ['submitted'], page: 1, pageSize: 1 }, signal)).total,
    enabled: enabled && companyId !== null && companyKey !== '',
    staleTime: 10_000,
    refetchInterval: REVIEW_COUNT_REFETCH_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });
  return query.data ?? null;
}

/**
 * The first line of the comment that sent a document back, for a returned row (T-1103 D1). Read
 * only for the rows that need it; the server decides what the caller may read.
 */
export function useReturnNote(itemId: string, enabled: boolean): string | null {
  const { companyKey, companyId } = useReviewCompany();
  const query = useQuery({
    queryKey: reviewKeys.comments(companyKey, itemId),
    queryFn: ({ signal }) => listReviewComments(itemId, signal, companyId),
    enabled: enabled && companyKey !== '',
    staleTime: 30_000,
    retry: false,
  });
  const rejections = (query.data ?? []).filter((c) => c.kind === 'rejection');
  const last = rejections[rejections.length - 1];
  if (!last) return null;
  const line = last.body.split('\n').find((l) => l.trim() !== '');
  return line ? line.trim() : null;
}

/** The states each My-submissions tab asks for. */
export const SUBMISSION_TAB_STATES: Record<'returned' | 'submitted' | 'posted' | 'all', readonly ReviewState[] | undefined> = {
  returned: ['returned'],
  submitted: ['submitted'],
  posted: ['posted', 'approved'],
  all: undefined,
};

/**
 * A company review item shaped as a queue row, so the practice queue's table, bulk approval and
 * shortcuts serve the company's Approvals unchanged (T-1103 D2). The "client" is the acting
 * company; there is no SLA on this side, so a row is never over it.
 */
export function toQueueRow(item: ReviewItemSummaryView, company: QueueCompanyRef, now: number = Date.now()): QueueItemView {
  const submitted = item.submittedAt ? Date.parse(item.submittedAt) : Number.NaN;
  const ageHours = Number.isNaN(submitted) ? 0 : Math.max(0, Math.floor((now - submitted) / 3_600_000));
  return {
    ...item,
    company,
    // A company viewer always sees a person here (T-1003 D2); fall back to the display name for a firm actor.
    submittedBy: { kind: 'person', id: item.submittedBy.id, name: item.submittedBy.name },
    ageHours,
    overSla: false,
  };
}
