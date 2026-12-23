import { budgetDetailView, budgetListResponse, budgetReportView, costCentreReportView } from '@books/shared';
import type {
  BudgetBody,
  BudgetDetailView,
  BudgetListResponse,
  BudgetReportQuery,
  BudgetReportView,
  CostCentreReportQuery,
  CostCentreReportView,
  UpdateBudgetBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';

/** M21 budgets client. Response shapes are checked in dev and test builds only. */
function checked<T>(schema: z.ZodTypeAny, raw: unknown, label: string): T {
  if (import.meta.env.DEV) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/budgets.ts: ${label} did not match the shared schema. ${result.error.message}`);
  }
  return raw as T;
}

const search = (query: Record<string, string | undefined>): string => {
  const params = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => Boolean(e[1])));
  return params.size > 0 ? `?${params.toString()}` : '';
};

export async function listBudgets(signal?: AbortSignal): Promise<BudgetListResponse> {
  return checked(budgetListResponse, await apiFetch<unknown>('/budgets', { signal }), 'GET /budgets');
}

export async function getBudget(id: string, signal?: AbortSignal): Promise<BudgetDetailView> {
  return checked(budgetDetailView, await apiFetch<unknown>(`/budgets/${encodeURIComponent(id)}`, { signal }), 'GET /budgets/:id');
}

export async function getBudgetReport(id: string, query: BudgetReportQuery, signal?: AbortSignal): Promise<BudgetReportView> {
  return checked(budgetReportView, await apiFetch<unknown>(`/budgets/${encodeURIComponent(id)}/report${search({ ...query })}`, { signal }), 'GET /budgets/:id/report');
}

export async function getCostCentreSummary(query: CostCentreReportQuery, signal?: AbortSignal): Promise<CostCentreReportView> {
  return checked(costCentreReportView, await apiFetch<unknown>(`/budgets/cost-centre-summary${search({ ...query })}`, { signal }), 'GET /budgets/cost-centre-summary');
}

export async function createBudget(body: BudgetBody): Promise<BudgetDetailView> {
  return checked(budgetDetailView, await apiFetch<unknown>('/budgets', { method: 'POST', body }), 'POST /budgets');
}

export async function updateBudget(id: string, body: UpdateBudgetBody): Promise<BudgetDetailView> {
  return checked(budgetDetailView, await apiFetch<unknown>(`/budgets/${encodeURIComponent(id)}`, { method: 'PUT', body }), 'PUT /budgets/:id');
}

export async function deleteBudget(id: string): Promise<void> {
  await apiFetch<unknown>(`/budgets/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Company in every key, so two companies never share an entry. */
export const budgetsKeys = {
  all: (companyKey: string) => ['budgets', companyKey] as const,
  list: (companyKey: string) => ['budgets', companyKey, 'list'] as const,
  detail: (companyKey: string, id: string) => ['budgets', companyKey, 'detail', id] as const,
  report: (companyKey: string, id: string, query: BudgetReportQuery) => ['budgets', companyKey, 'report', id, query] as const,
  costCentres: (companyKey: string, query: CostCentreReportQuery) => ['budgets', companyKey, 'cost-centres', query] as const,
};
