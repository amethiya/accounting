import type { ReviewStatusView } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useReviewCompany } from './useReviewCompany.js';
import {
  getReviewEvent,
  getReviewItem,
  getReviewStatus,
  listReviewComments,
  listReviewEvents,
  reviewKeys,
} from '../../../shared/api/review.js';

/** The only document type the author screens handle so far (T-1002 D1). */
export const MANUAL_VOUCHER_DOCUMENT = 'manual_voucher';

/**
 * What the server offers for one document (T-1003 #7): the review item if there is one, the
 * route a submission would take, and the capabilities. Never served stale: the answer changes
 * whenever anyone acts on the document. `null` ids disable the query.
 */
export function useReviewStatus(documentType: string, documentId: string | null, enabled = true) {
  const { companyKey } = useReviewCompany();
  return useQuery({
    queryKey: reviewKeys.status(companyKey, documentType, documentId ?? ''),
    queryFn: ({ signal }) => getReviewStatus(documentType, documentId as string, signal),
    enabled: enabled && documentId !== null && companyKey !== '',
    staleTime: 0,
    retry: false,
  });
}

/** The timeline of one item, oldest first, without snapshots (T-1003 #3). */
export function useReviewEvents(itemId: string | null) {
  const { companyKey, companyId } = useReviewCompany();
  return useQuery({
    queryKey: reviewKeys.events(companyKey, itemId ?? ''),
    queryFn: ({ signal }) => listReviewEvents(itemId as string, signal, companyId),
    enabled: itemId !== null,
    staleTime: 0,
  });
}

/** One event's snapshots, fetched only when someone opens the diff (T-1003 D8). */
export function useReviewEventSnapshots(itemId: string | null, seq: number | null) {
  const { companyKey, companyId } = useReviewCompany();
  return useQuery({
    queryKey: reviewKeys.event(companyKey, itemId ?? '', seq ?? 0),
    queryFn: ({ signal }) => getReviewEvent(itemId as string, seq as number, signal, companyId),
    enabled: itemId !== null && seq !== null,
    staleTime: 5 * 60_000,
  });
}

/** The comment thread of one item, oldest first; internal notes arrive only for firm viewers (T-1003 D3). */
export function useReviewComments(itemId: string | null) {
  const { companyKey, companyId } = useReviewCompany();
  return useQuery({
    queryKey: reviewKeys.comments(companyKey, itemId ?? ''),
    queryFn: ({ signal }) => listReviewComments(itemId as string, signal, companyId),
    enabled: itemId !== null,
    staleTime: 0,
  });
}

/** Drops every review read of this company, so status, timeline and comments refetch together. */
export function useInvalidateReview(): () => Promise<void> {
  const queryClient = useQueryClient();
  const { companyKey } = useReviewCompany();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: reviewKeys.company(companyKey) }), [queryClient, companyKey]);
}

/** The status read straight from the cache (or the network), for flows that need it once, right now. */
export function useFetchReviewStatus(): (documentType: string, documentId: string) => Promise<ReviewStatusView> {
  const queryClient = useQueryClient();
  const { companyKey } = useReviewCompany();
  return useCallback(
    (documentType, documentId) =>
      queryClient.fetchQuery({
        queryKey: reviewKeys.status(companyKey, documentType, documentId),
        queryFn: ({ signal }) => getReviewStatus(documentType, documentId, signal),
        staleTime: 0,
      }),
    [queryClient, companyKey],
  );
}

/**
 * One review item with everything the review screen shows (T-1003 #2): the snapshot, the voucher
 * preview, the validation and the capabilities. Under a `ReviewCompanyProvider` it is read for that
 * client. Never served stale: anyone's action changes the answer.
 */
export function useReviewItemDetail(itemId: string | null) {
  const { companyKey, companyId } = useReviewCompany();
  return useQuery({
    queryKey: reviewKeys.item(companyKey, itemId ?? ''),
    queryFn: ({ signal }) => getReviewItem(itemId as string, signal, companyId),
    enabled: itemId !== null && companyKey !== '',
    staleTime: 0,
    retry: false,
  });
}
