import type { ApprovalRuleBody } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { createApprovalRule, deleteApprovalRule, getApprovalRules, settingsKeys, updateApprovalRule } from '../../../shared/api/settings.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

export function useApprovalRules() {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: settingsKeys.approvalRules(companyKey),
    queryFn: ({ signal }) => getApprovalRules(signal),
    enabled: companyKey !== '',
    staleTime: 0,
  });
}

/** Creates (no `target`) or replaces a rule. The answer is the whole list, which replaces the cache. */
export function useSaveApprovalRule() {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({
    mutationFn: ({ target, body }: { target: { id: string; version: number } | null; body: ApprovalRuleBody }) =>
      target ? updateApprovalRule(target.id, { ...body, expectedVersion: target.version }) : createApprovalRule(body),
    onSuccess: (view) => queryClient.setQueryData(settingsKeys.approvalRules(companyKey), view),
    onError: () => queryClient.invalidateQueries({ queryKey: settingsKeys.approvalRules(companyKey) }),
  });
}

export function useDeleteApprovalRule() {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({
    mutationFn: (id: string) => deleteApprovalRule(id),
    onSuccess: (view) => queryClient.setQueryData(settingsKeys.approvalRules(companyKey), view),
    onError: () => queryClient.invalidateQueries({ queryKey: settingsKeys.approvalRules(companyKey) }),
  });
}
