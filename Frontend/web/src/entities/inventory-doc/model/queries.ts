import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { getInventoryDoc, inventoryDocKeys, inventoryKeys, listInventoryDocs } from '../../../shared/api/inventory.js';
import type { InventoryDocKind, InventoryDocListParams } from '../../../shared/api/inventory.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** A page of transfers or adjustments (`inventory.view`). Keeps the previous page on screen while the next loads. */
export function useInventoryDocList(kind: InventoryDocKind, params: InventoryDocListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: inventoryDocKeys.list(companyKey, kind, params),
    queryFn: ({ signal }) => listInventoryDocs(kind, params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One stock document with its lines. `companyId` is the review screen's client (T-1102 D2); `null` id disables the query. */
export function useInventoryDoc<K extends InventoryDocKind>(kind: K, id: string | null, companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: inventoryDocKeys.detail(companyKey, kind, id ?? ''),
    queryFn: ({ signal }) => getInventoryDoc(kind, id as string, signal, companyId),
    enabled: id !== null && companyKey !== '',
    staleTime: 0,
  });
}

/**
 * Every stock-document write drops the whole `['inventory', company]` family (lists, stock
 * tables, ledgers and counters change together), the way the godown writes do (T-1208 D6).
 */
export function useInvalidateInventoryDocs(companyId?: string): () => Promise<void> {
  const queryClient = useQueryClient();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useCallback(() => queryClient.invalidateQueries({ queryKey: inventoryKeys.company(companyKey) }), [queryClient, companyKey]);
}
