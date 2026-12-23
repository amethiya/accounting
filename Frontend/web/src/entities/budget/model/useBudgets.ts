import type { BudgetBody, BudgetReportQuery, CostCentreReportQuery } from '@books/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { budgetsKeys, createBudget, deleteBudget, getBudget, getBudgetReport, getCostCentreSummary, listBudgets, updateBudget } from '../../../shared/api/budgets.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

export function useBudgetList() {
  const companyKey = useCompanyKey();
  return useQuery({ queryKey: budgetsKeys.list(companyKey), queryFn: ({ signal }) => listBudgets(signal), staleTime: 0 });
}

export function useBudget(id: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({ queryKey: budgetsKeys.detail(companyKey, id ?? ''), queryFn: ({ signal }) => getBudget(id ?? '', signal), enabled: id !== null, staleTime: 0 });
}

/** Always refetched on open: the actual figures move with every posting. */
export function useBudgetReport(id: string, query: BudgetReportQuery) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: budgetsKeys.report(companyKey, id, query),
    queryFn: ({ signal }) => getBudgetReport(id, query, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function useCostCentreSummary(query: CostCentreReportQuery) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: budgetsKeys.costCentres(companyKey, query),
    queryFn: ({ signal }) => getCostCentreSummary(query, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

/** Creates (no `target`) or replaces a budget. */
export function useSaveBudget() {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({
    mutationFn: ({ target, body }: { target: { id: string; version: number } | null; body: BudgetBody }) =>
      target ? updateBudget(target.id, { ...body, expectedVersion: target.version }) : createBudget(body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: budgetsKeys.all(companyKey) }),
  });
}

export function useDeleteBudget() {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({
    mutationFn: (id: string) => deleteBudget(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: budgetsKeys.list(companyKey) }),
  });
}
