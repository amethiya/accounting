import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { fetchAllMasterPages, mastersKeys } from '../../../shared/api/masters.js';
import { getPurchaseDefaults, getPurchaseDocument, listPurchaseDocuments, purchaseKeys } from '../../../shared/api/purchase.js';
import type { PurchaseListParams, PurchaseSegmentType } from '../../../shared/api/purchase.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** `GET /purchase/defaults`: the company's GSTIN and state, round-off, terms and the features that decide the tabs. Cheap and stable, so cached a minute. */
export function usePurchaseDefaults(companyId?: string, enabled = true) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: purchaseKeys.defaults(companyKey),
    queryFn: ({ signal }) => getPurchaseDefaults(signal, companyId),
    enabled: enabled && companyKey !== '',
    staleTime: 60_000,
  });
}

/** A page of purchase documents (`purchase.view`). Keeps the previous page on screen while the next loads. */
export function usePurchaseDocumentList(type: PurchaseSegmentType, params: PurchaseListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: purchaseKeys.list(companyKey, type, params),
    queryFn: ({ signal }) => listPurchaseDocuments(type, params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== '',
  });
}

/** One purchase document with its lines. `companyId` is the review screen's client; a `null` id disables the query. */
export function usePurchaseDocument(type: PurchaseSegmentType, id: string | null, companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: purchaseKeys.detail(companyKey, type, id ?? ''),
    queryFn: ({ signal }) => getPurchaseDocument(type, id as string, signal, companyId),
    enabled: id !== null && companyKey !== '',
    staleTime: 0,
  });
}

/** The company's GST rates (rate and cess), for the line grid's GST select and the live totals. One page of 200 is the whole list. */
export function usePurchaseTaxRates(companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: [...mastersKeys.allOf(companyKey, 'tax-rates'), 'active'] as const,
    queryFn: async () => (await fetchAllMasterPages('tax-rates', { status: 'all', pageSize: 200 }, 10, companyId)).data,
    enabled: companyKey !== '',
    staleTime: 60_000,
  });
}

/**
 * Every purchase write drops the whole `['purchase', company]` family and the stock reads (a post or a cancel moves
 * stock), the way inventory and sales writes do (T-1411 D9).
 */
export function useInvalidatePurchase(companyId?: string): () => Promise<void> {
  const queryClient = useQueryClient();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: purchaseKeys.company(companyKey) }),
      queryClient.invalidateQueries({ queryKey: ['inventory', companyKey] }),
    ]);
  }, [queryClient, companyKey]);
}
