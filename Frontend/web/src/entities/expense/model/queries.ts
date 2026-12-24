import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { ExpensePartyOption } from './form.js';
import { expenseKeys, getExpense, getExpenseDefaults, getExpenseRecurring, listExpenseRecurring, listExpenses } from '../../../shared/api/expenses.js';
import type { ExpenseListParams, ExpenseRecurringListParams } from '../../../shared/api/expenses.js';
import { fetchAllMasterPages, getMaster, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/**
 * `GET /expenses/defaults`: the company's GSTIN and state, payment accounts, categories and the features that decide the tabs. Cheap, so cached a minute
 * but refetched on every mount: the Settings feature switch does not invalidate this key, and the Recurring tab and its gates must follow it (T-1513 AC1).
 */
export function useExpenseDefaults(companyId?: string, enabled = true) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: expenseKeys.defaults(companyKey),
    queryFn: ({ signal }) => getExpenseDefaults(signal, companyId),
    enabled: enabled && companyKey !== '',
    staleTime: 60_000,
    refetchOnMount: 'always',
  });
}

/** A page of expenses (`expenses.view`). Keeps the previous page on screen while the next loads. */
export function useExpenseList(params: ExpenseListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: expenseKeys.list(companyKey, params),
    queryFn: ({ signal }) => listExpenses(params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== '',
  });
}

/** One expense with its lines. `companyId` is the review screen's client; a `null` id disables the query. */
export function useExpense(id: string | null, companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: expenseKeys.detail(companyKey, id ?? ''),
    queryFn: ({ signal }) => getExpense(id as string, signal, companyId),
    enabled: id !== null && companyKey !== '',
    staleTime: 0,
  });
}

/** The company's GST rates (rate and cess), for the line grid's GST select and the live totals. One page of 200 is the whole list. */
export function useExpenseTaxRates(companyId?: string) {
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
 * Every expense write drops the whole `['expenses', company]` family and the accounting book reads (a post or a cancel
 * moves the books), the way purchase writes do (T-1511 D9).
 */
export function useInvalidateExpenses(companyId?: string): () => Promise<void> {
  const queryClient = useQueryClient();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: expenseKeys.company(companyKey),
      }),
      queryClient.invalidateQueries({ queryKey: ['accounting', companyKey] }),
    ]);
  }, [queryClient, companyKey]);
}

// ------------------------------------------------------------------ recurring profiles (T-1513)

/** A page of recurring expense profiles (`expenses.view`). */
export function useExpenseRecurringList(params: ExpenseRecurringListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: expenseKeys.recurringList(companyKey, params),
    queryFn: ({ signal }) => listExpenseRecurring(params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== '',
  });
}

/** One recurring profile with its template and recent expenses. A `null` id disables the query. */
export function useExpenseRecurring(id: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: expenseKeys.recurring(companyKey, id ?? ''),
    queryFn: ({ signal }) => getExpenseRecurring(id as string, signal),
    enabled: id !== null && companyKey !== '',
    staleTime: 0,
  });
}

/** The supplier a saved template names, fetched by id so the entry form can show it (null while there is none). */
export function useExpenseTemplateParty(partyId: string | null | undefined) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: [...expenseKeys.company(companyKey), 'recurring-party', partyId ?? ''] as const,
    queryFn: async () => {
      const row = await getMaster('parties', partyId as string);
      return {
        id: row.id,
        name: row.name,
        gstin: row.gstin,
        stateCode: row.stateCode,
        creditDays: row.creditDays,
      } satisfies ExpensePartyOption;
    },
    enabled: Boolean(partyId) && companyKey !== '',
    staleTime: 0,
  });
}
