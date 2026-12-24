import type { BankRuleResponse, PreviewBankRuleBody, SaveBankRuleBody } from '@books/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';

import { applyBankRules, listBankRules, previewBankRule, removeBankRule, saveBankRule, setBankRuleStatus, statementKeys } from '../../../shared/api/statement.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';

export function useBankRules() {
  const companyKey = useCompanyKey();
  return useQuery({ queryKey: statementKeys.rules(companyKey), queryFn: listBankRules });
}

/** The waiting lines a rule would catch; `null` while the words are not usable yet. */
export function useBankRulePreview(body: PreviewBankRuleBody | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: statementKeys.rulePreview(companyKey, body),
    queryFn: () => previewBankRule(body as PreviewBankRuleBody),
    enabled: body !== null,
    placeholderData: keepPreviousData,
  });
}

/** A rule can fill lines in, so every statement figure on screen is read again. */
function useRuleMutation<V, R>(send: (variables: V) => Promise<R>) {
  const invalidate = useInvalidateStatement();
  return useMutation({ mutationFn: send, onSettled: () => invalidate() });
}

export const useSaveBankRule = () => useRuleMutation((v: { id: string | null; body: SaveBankRuleBody }) => saveBankRule(v.id, v.body));
export const useApplyBankRules = () => useRuleMutation((_: void) => applyBankRules());
export const useSetBankRuleStatus = () => useRuleMutation((v: { id: string; status: BankRuleResponse['status'] }) => setBankRuleStatus(v.id, v.status));
export const useRemoveBankRule = () => useRuleMutation((id: string) => removeBankRule(id));
