import { companyGroupView, companyGroupsResponse, groupAdjustmentsResponse, groupCompanyOptionsResponse, groupReportView } from '@books/shared';
import type {
  CompanyGroupBody,
  CompanyGroupView,
  CompanyGroupsResponse,
  GroupAdjustmentBody,
  GroupAdjustmentsResponse,
  GroupCompanyOptionsResponse,
  GroupReportQuery,
  GroupReportView,
  UpdateCompanyGroupBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';

/** M25 group reports client. Response shapes are checked in dev and test builds only. */
function checked<T>(schema: z.ZodTypeAny, raw: unknown, label: string): T {
  if (import.meta.env.DEV) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/companyGroups.ts: ${label} did not match the shared schema. ${result.error.message}`);
  }
  return raw as T;
}

const search = (query: Record<string, string | undefined>): string => {
  const params = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => Boolean(e[1])));
  return params.size > 0 ? `?${params.toString()}` : '';
};

const base = (id: string): string => `/company-groups/${encodeURIComponent(id)}`;

export async function listCompanyGroups(signal?: AbortSignal): Promise<CompanyGroupsResponse> {
  return checked(companyGroupsResponse, await apiFetch<unknown>('/company-groups', { signal }), 'GET /company-groups');
}

export async function listGroupCompanyOptions(term: string, signal?: AbortSignal): Promise<GroupCompanyOptionsResponse> {
  return checked(groupCompanyOptionsResponse, await apiFetch<unknown>(`/company-groups/company-options${search({ search: term })}`, { signal }), 'GET /company-groups/company-options');
}

export async function createCompanyGroup(body: CompanyGroupBody): Promise<CompanyGroupView> {
  return checked(companyGroupView, await apiFetch<unknown>('/company-groups', { method: 'POST', body }), 'POST /company-groups');
}

export async function updateCompanyGroup(id: string, body: UpdateCompanyGroupBody): Promise<CompanyGroupView> {
  return checked(companyGroupView, await apiFetch<unknown>(base(id), { method: 'PUT', body }), 'PUT /company-groups/:id');
}

export async function deleteCompanyGroup(id: string): Promise<void> {
  await apiFetch<unknown>(base(id), { method: 'DELETE' });
}

export async function getGroupReport(id: string, query: GroupReportQuery, signal?: AbortSignal): Promise<GroupReportView> {
  return checked(groupReportView, await apiFetch<unknown>(`${base(id)}/report${search({ ...query })}`, { signal }), 'GET /company-groups/:id/report');
}

export async function listGroupAdjustments(id: string, signal?: AbortSignal): Promise<GroupAdjustmentsResponse> {
  return checked(groupAdjustmentsResponse, await apiFetch<unknown>(`${base(id)}/adjustments`, { signal }), 'GET /company-groups/:id/adjustments');
}

export async function createGroupAdjustment(id: string, body: GroupAdjustmentBody): Promise<GroupAdjustmentsResponse> {
  return checked(groupAdjustmentsResponse, await apiFetch<unknown>(`${base(id)}/adjustments`, { method: 'POST', body }), 'POST /company-groups/:id/adjustments');
}

export async function deleteGroupAdjustment(id: string, adjustmentId: string): Promise<GroupAdjustmentsResponse> {
  return checked(
    groupAdjustmentsResponse,
    await apiFetch<unknown>(`${base(id)}/adjustments/${encodeURIComponent(adjustmentId)}`, { method: 'DELETE' }),
    'DELETE /company-groups/:id/adjustments/:adjustmentId',
  );
}

/** Keyed by the active company too: what a person may read is decided again after a switch. */
export const companyGroupKeys = {
  all: (companyKey: string) => ['company-groups', companyKey] as const,
  list: (companyKey: string) => ['company-groups', companyKey, 'list'] as const,
  options: (companyKey: string, term: string) => ['company-groups', companyKey, 'options', term] as const,
  report: (companyKey: string, id: string, query: GroupReportQuery) => ['company-groups', companyKey, 'report', id, query] as const,
  adjustments: (companyKey: string, id: string) => ['company-groups', companyKey, 'adjustments', id] as const,
};
