import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { RECEIPT_POLL_MAX_MS, RECEIPT_POLL_MS, isReceiptBusy } from './limits.js';
import { expenseKeys, getReceipt, getReceiptContent, listReceipts } from '../../../shared/api/expenses.js';
import type { ReceiptListParams } from '../../../shared/api/expenses.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/**
 * One receipt. While it is queued or processing the query polls every 1.5 s, and stops when it is read, when it failed,
 * after two minutes (`timedOut` then says "still reading, keep typing") or when the component unmounts (T-1512 D3).
 */
export function useReceipt(id: string | null, options: { poll?: boolean; companyId?: string | undefined } = {}) {
  const sessionKey = useCompanyKey();
  const companyKey = options.companyId ?? sessionKey;
  const poll = options.poll ?? true;
  const startedAt = useRef<{ id: string | null; at: number }>({ id, at: Date.now() });
  if (startedAt.current.id !== id) startedAt.current = { id, at: Date.now() };
  const wasBusy = useRef(false);
  const [timedOut, setTimedOut] = useState(false);
  const query = useQuery({
    queryKey: expenseKeys.receipt(companyKey, id ?? ''),
    queryFn: ({ signal }) => getReceipt(id as string, signal, options.companyId),
    enabled: id !== null && companyKey !== '',
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      if (!poll || status === undefined || !isReceiptBusy(status)) {
        wasBusy.current = false;
        return false;
      }
      // Reset the two-minute window synchronously on the not-busy -> busy edge (first load or Retry), because TanStack
      // computes this interval before any effect runs; an effect-only reset left the stale start and stopped polling.
      if (!wasBusy.current) {
        wasBusy.current = true;
        startedAt.current = { id, at: Date.now() };
      }
      return Date.now() - startedAt.current.at < RECEIPT_POLL_MAX_MS ? RECEIPT_POLL_MS : false;
    },
  });
  const busy = query.data !== undefined && isReceiptBusy(query.data.status);
  useEffect(() => {
    setTimedOut(false);
    if (!busy || !poll) return undefined;
    // The two minutes run from when the receipt last became queued/processing (first load or Retry), not from mount;
    // refetchInterval resets startedAt on that edge before this effect runs.
    const left = Math.max(0, RECEIPT_POLL_MAX_MS - (Date.now() - startedAt.current.at));
    const timer = window.setTimeout(() => setTimedOut(true), left);
    return () => window.clearTimeout(timer);
  }, [busy, poll, id]);
  return { ...query, timedOut: busy && timedOut };
}

/** A page of receipts for the Receipts tab (`expenses.view`; the interim API returns the caller's own). */
export function useReceiptList(params: ReceiptListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: expenseKeys.receiptList(companyKey, params),
    queryFn: ({ signal }) => listReceipts(params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== '',
    // A row still being read refreshes itself, so "Reading" turns into the read vendor and total without a reload.
    refetchInterval: (q) => (q.state.data?.data.some((r) => isReceiptBusy(r.status)) ? 3000 : false),
  });
}

/** After any receipt write: the receipt family and the expense family (receipt counts and links change). */
export function useInvalidateReceipts(): () => Promise<void> {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: expenseKeys.company(companyKey) });
  }, [queryClient, companyKey]);
}

/**
 * The stored file as an object URL for the preview. Fetched once per id; the URL is revoked when the id changes or the
 * component unmounts, so no object URL outlives the screen (T-1512 D5, AC 7).
 */
export function useReceiptBlobUrl(id: string | null, companyId?: string): { url: string | null; contentType: string | null; loading: boolean; failed: boolean } {
  const [state, setState] = useState<{ id: string; url: string; contentType: string } | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  useEffect(() => {
    if (id === null) return undefined;
    const controller = new AbortController();
    let created: string | null = null;
    setFailedId(null);
    getReceiptContent(id, false, controller.signal, companyId)
      .then(({ blob }) => {
        if (controller.signal.aborted) return;
        created = URL.createObjectURL(blob);
        setState({ id, url: created, contentType: blob.type });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedId(id);
      });
    return () => {
      controller.abort();
      if (created) URL.revokeObjectURL(created);
      setState((current) => (current && current.url === created ? null : current));
    };
  }, [id, companyId]);
  const ready = state !== null && state.id === id ? state : null;
  return { url: ready?.url ?? null, contentType: ready?.contentType ?? null, loading: id !== null && ready === null && failedId !== id, failed: id !== null && failedId === id };
}
