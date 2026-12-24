import { keepPreviousData, useQuery } from '@tanstack/react-query';

import {
  getGst2bUpload,
  getItcCandidates,
  getItcMatch,
  getItcMatchSummary,
  gstKeys,
  listGst2bUploads,
} from '../../../shared/api/gst.js';
import type { ItcMatchParams } from '../../../shared/api/gst.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

/** Every upload of one month, discarded ones included (the history drawer shows them). `gst.view`. */
export function useGst2bUploads(period: string | null, enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.uploads(companyKey, period ?? ''),
    queryFn: ({ signal }) => listGst2bUploads({ period: period ?? '', includeDiscarded: true }, signal),
    enabled: allowed && enabled && companyKey !== '' && period !== null,
    staleTime: 0,
  });
}

/** One upload; while it is queued or processing it is re-read every 2 seconds (T-1913 D3). */
export function useGst2bUpload(id: string | null) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.upload(companyKey, id ?? ''),
    queryFn: ({ signal }) => getGst2bUpload(id ?? '', signal),
    enabled: allowed && companyKey !== '' && id !== null,
    staleTime: 0,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === 'queued' || status === 'processing' ? 2000 : false;
    },
  });
}

/** The status counts and the claimable-credit totals of one month. Works without an upload (books-only, `upload: null`). */
export function useItcMatchSummary(period: string | null, enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.itcSummary(companyKey, period ?? ''),
    queryFn: ({ signal }) => getItcMatchSummary(period ?? '', signal),
    enabled: allowed && enabled && companyKey !== '' && period !== null,
    staleTime: 0,
  });
}

/** The match table, paged on the server. Keeps the previous page on screen while the next loads. */
export function useItcMatch(period: string | null, params: ItcMatchParams, enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.itcMatch(companyKey, period ?? '', params),
    queryFn: ({ signal }) => getItcMatch(period ?? '', params, signal),
    enabled: allowed && enabled && companyKey !== '' && period !== null,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

/** Unmatched books documents of the same supplier that the 2B row could be linked to. */
export function useItcCandidates(period: string | null, rowKey: string | null, search: string) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.itcCandidates(companyKey, period ?? '', rowKey ?? '', search),
    queryFn: ({ signal }) => getItcCandidates(period ?? '', rowKey ?? '', search || undefined, signal),
    enabled: allowed && companyKey !== '' && period !== null && rowKey !== null,
    staleTime: 0,
  });
}
