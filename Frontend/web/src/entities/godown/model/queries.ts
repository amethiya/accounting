import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createGodown,
  getGodown,
  inventoryKeys,
  listGodowns,
  makeGodownDefault,
  setGodownStatus,
  updateGodown,
} from '../../../shared/api/inventory.js';
import type { GodownListParams } from '../../../shared/api/inventory.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

/** A page of godowns for the management list (`status` defaults to all there). */
export function useGodownList(params: GodownListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: inventoryKeys.godowns(companyKey, params),
    queryFn: ({ signal }) => listGodowns(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One godown by id, for an edit link whose row is not on the current page. */
export function useGodownDetail(id: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: [...inventoryKeys.company(companyKey), 'godown', id ?? ''] as const,
    queryFn: ({ signal }) => getGodown(id as string, signal),
    enabled: id !== null,
  });
}

/** Active godowns for a picker. Godowns are few, so one page of 200 is the whole list. */
export function useGodownOptions(enabled = true, companyId?: string) {
  const sessionKey = useCompanyKey();
  // The review screen's reviewer editors read the client's godowns, never the firm's (T-1102 D2).
  const companyKey = companyId ?? sessionKey;
  const allowed = usePermission('inventory.view');
  return useQuery({
    queryKey: inventoryKeys.godownOptions(companyKey),
    queryFn: ({ signal }) => listGodowns({ status: 'active', pageSize: 200, sort: 'name:asc' }, signal, companyId),
    enabled: enabled && (allowed || companyId !== undefined) && companyKey !== '',
    staleTime: 30_000,
  });
}

/**
 * Godown writes can change the sub-nav (the default godown), the stock tables and the summary
 * counters, so every write drops the whole inventory family rather than targeting one list.
 */
function useInvalidateInventory() {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return () => queryClient.invalidateQueries({ queryKey: inventoryKeys.company(companyKey) });
}

export function useCreateGodown() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: createGodown,
    onSuccess: () => void invalidate(),
  });
}

export function useUpdateGodown() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof updateGodown>[1] }) => updateGodown(id, patch),
    onSuccess: () => void invalidate(),
  });
}

export function useSetGodownStatus() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'inactive' }) => setGodownStatus(id, status),
    onSuccess: () => void invalidate(),
  });
}

export function useMakeGodownDefault() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (id: string) => makeGodownDefault(id),
    onSuccess: () => void invalidate(),
  });
}
