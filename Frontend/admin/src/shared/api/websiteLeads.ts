import { websiteLead, websiteLeadListResponse } from '@books/shared';
import type { WebsiteLead, WebsiteLeadListResponse, WebsiteLeadStatus } from '@books/shared';

import { apiFetch } from './client.js';

export interface WebsiteLeadFilters {
  status: WebsiteLeadStatus | null;
  search: string;
  page: number;
  pageSize: number;
}

/** `GET /api/v1/platform/website-leads` (T-5002): demo requests from the public website, newest first. */
export async function getWebsiteLeads(filters: WebsiteLeadFilters, signal?: AbortSignal): Promise<WebsiteLeadListResponse> {
  const params = new URLSearchParams({ page: String(filters.page), pageSize: String(filters.pageSize) });
  if (filters.status) params.set('status', filters.status);
  if (filters.search.trim()) params.set('search', filters.search.trim());
  const raw = await apiFetch<unknown>(`/platform/website-leads?${params.toString()}`, signal ? { signal } : {});
  return websiteLeadListResponse.parse(raw);
}

export async function setWebsiteLeadStatus(id: string, status: WebsiteLeadStatus): Promise<WebsiteLead> {
  return websiteLead.parse(await apiFetch<unknown>(`/platform/website-leads/${id}`, { method: 'PATCH', body: { status } }));
}

/** Deletes the visitor's details for good (they asked, or the request is junk). */
export async function deleteWebsiteLead(id: string): Promise<void> {
  await apiFetch<unknown>(`/platform/website-leads/${id}`, { method: 'DELETE' });
}

export type { WebsiteLead, WebsiteLeadListResponse, WebsiteLeadStatus };
