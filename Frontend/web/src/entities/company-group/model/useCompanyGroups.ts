import type { CompanyGroupBody, GroupAdjustmentBody, GroupReportQuery } from '@books/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  companyGroupKeys,
  createCompanyGroup,
  createGroupAdjustment,
  deleteCompanyGroup,
  deleteGroupAdjustment,
  getGroupReport,
  listCompanyGroups,
  listGroupAdjustments,
  listGroupCompanyOptions,
  updateCompanyGroup,
} from '../../../shared/api/companyGroups.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

export function useCompanyGroups() {
  const companyKey = useCompanyKey();
  return useQuery({ queryKey: companyGroupKeys.list(companyKey), queryFn: ({ signal }) => listCompanyGroups(signal), staleTime: 0 });
}

export function useGroupCompanyOptions(term: string) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: companyGroupKeys.options(companyKey, term),
    queryFn: ({ signal }) => listGroupCompanyOptions(term, signal),
    placeholderData: keepPreviousData,
  });
}

/** Always refetched on open: every company keeps posting. */
export function useGroupReport(id: string, query: GroupReportQuery) {
  const companyKey = useCompanyKey();
  return useQuery({ queryKey: companyGroupKeys.report(companyKey, id, query), queryFn: ({ signal }) => getGroupReport(id, query, signal), staleTime: 0 });
}

export function useGroupAdjustments(id: string) {
  const companyKey = useCompanyKey();
  return useQuery({ queryKey: companyGroupKeys.adjustments(companyKey, id), queryFn: ({ signal }) => listGroupAdjustments(id, signal), staleTime: 0 });
}

function useGroupMutation<V, R>(mutationFn: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({ mutationFn, onSettled: () => queryClient.invalidateQueries({ queryKey: companyGroupKeys.all(companyKey) }) });
}

/** Creates (no `target`) or replaces a group. */
export const useSaveCompanyGroup = () =>
  useGroupMutation(({ target, body }: { target: { id: string; version: number } | null; body: CompanyGroupBody }) =>
    target ? updateCompanyGroup(target.id, { ...body, expectedVersion: target.version }) : createCompanyGroup(body),
  );
export const useDeleteCompanyGroup = () => useGroupMutation((id: string) => deleteCompanyGroup(id));
export const useAddGroupAdjustment = (groupId: string) => useGroupMutation((body: GroupAdjustmentBody) => createGroupAdjustment(groupId, body));
export const useDeleteGroupAdjustment = (groupId: string) => useGroupMutation((id: string) => deleteGroupAdjustment(groupId, id));
