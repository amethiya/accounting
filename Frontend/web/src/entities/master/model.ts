import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  companyKeyFor,
  createMaster,
  getMaster,
  listMasters,
  mastersKeys,
  setMasterStatus,
  updateMaster,
} from '../../shared/api/masters.js';
import type {
  MasterCreateBody,
  MasterListQueryFor,
  MasterResource,
  MasterRow,
  MasterUpdateBody,
} from '../../shared/api/masters.js';
import { useSessionStore } from '../../shared/model/session.store.js';

/** Every masters hook below keys off the active company, matching `shared/api/masters.ts`'s `mastersKeys` (defense in depth alongside `QueryProvider`'s wholesale `['masters']` clear on a company change). */
function useCompanyKey(): string {
  return useSessionStore((state) => companyKeyFor(state.activeCompanyId));
}

/** A paginated list for one resource. `placeholderData: keepPreviousData` so paging/sorting never flashes a skeleton (T-0311 WP-E1). */
export function useMasterList<R extends MasterResource>(resource: R, query: MasterListQueryFor<R>, { enabled = true }: { enabled?: boolean } = {}) {
  const companyKey = useCompanyKey();
  return useQuery({
    enabled,
    queryKey: mastersKeys.list(companyKey, resource, query),
    queryFn: () => listMasters(resource, query),
    placeholderData: keepPreviousData,
  });
}

/** A single row by id. `enabled: false` while `id` is `null` (e.g. the detail panel isn't open yet). */
export function useMasterDetail<R extends MasterResource>(resource: R, id: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: mastersKeys.detail(companyKey, resource, id ?? ''),
    queryFn: () => getMaster(resource, id as string),
    enabled: id !== null,
  });
}

/**
 * Every masters mutation invalidates `mastersKeys.all` wholesale rather than
 * its own list/detail keys — deliberate (see `shared/api/masters.ts`'s doc
 * comment): a party create also creates a ledger, an expense-category create
 * can create a ledger, and so on, so precise invalidation is exactly where
 * stale-balance bugs come from.
 */
function useInvalidateAllMasters() {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return () => queryClient.invalidateQueries({ queryKey: mastersKeys.all(companyKey) });
}

export function useCreateMaster<R extends MasterResource>(resource: R) {
  const invalidateAll = useInvalidateAllMasters();
  return useMutation({
    mutationFn: (body: MasterCreateBody<R>) => createMaster(resource, body),
    onSuccess: () => {
      void invalidateAll();
    },
  });
}

export interface UpdateMasterVariables<R extends MasterResource> {
  id: string;
  patch: Partial<MasterUpdateBody<R>>;
}

export function useUpdateMaster<R extends MasterResource>(resource: R) {
  const invalidateAll = useInvalidateAllMasters();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateMasterVariables<R>) => updateMaster(resource, id, patch),
    onSuccess: () => {
      void invalidateAll();
    },
  });
}

export interface SetMasterStatusVariables {
  id: string;
  status: 'active' | 'inactive';
}

/**
 * The status mutation on its own, with no toast and no confirmation — that
 * orchestration (the danger `ConfirmDialog`, the success/409 toast) lives in
 * `features/change-master-status`, which is where the resource's display
 * name and the server's 409 message actually get shown to the user.
 */
export function useSetMasterStatus<R extends MasterResource>(resource: R) {
  const invalidateAll = useInvalidateAllMasters();
  return useMutation({
    mutationFn: ({ id, status }: SetMasterStatusVariables) => setMasterStatus(resource, id, status),
    onSuccess: () => {
      void invalidateAll();
    },
  });
}

export type { MasterRow };
