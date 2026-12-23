import { discoveredCompanyList, supportAccess, supportAccessList } from '@books/shared';
import type { RequestSupportAccessBody, SupportAccess, SupportAccessList } from '@books/shared';

import { apiFetch } from './client.js';

/** Support access with the company's consent (M46): the platform's side. */
export async function listSupportAccess(params: { page: number; pageSize: number }, signal?: AbortSignal): Promise<SupportAccessList> {
  const query = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
  return supportAccessList.parse(await apiFetch<unknown>(`/admin/support-access?${query.toString()}`, signal ? { signal } : {}));
}

export async function requestSupportAccess(body: RequestSupportAccessBody): Promise<SupportAccess> {
  return supportAccess.parse(await apiFetch<unknown>('/admin/support-access', { method: 'POST', body }));
}

/** Withdraws a waiting request, or ends an open window early. */
export async function endSupportAccess(id: string): Promise<SupportAccess> {
  return supportAccess.parse(await apiFetch<unknown>(`/admin/support-access/${id}/end`, { method: 'POST' }));
}

export interface FoundCompany {
  id: string;
  name: string;
  gstin: string | null;
}

export async function searchCompanies(search: string, signal?: AbortSignal): Promise<FoundCompany[]> {
  const query = new URLSearchParams({ pageSize: '10', ...(search.trim() === '' ? {} : { search: search.trim() }) });
  const found = discoveredCompanyList.parse(await apiFetch<unknown>(`/companies?${query.toString()}`, signal ? { signal } : {}));
  return found.data.map(({ id, name, gstin }) => ({ id, name, gstin }));
}
