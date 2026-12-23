import {
  bulkClientsResult,
  onboardPartnerResult,
  partnerDetail,
  partnerSlugCheck,
  partnerSummaryList,
} from '@books/shared';
import type {
  BulkClientsBody,
  BulkClientsResult,
  OnboardPartnerBody,
  OnboardPartnerResult,
  PartnerDetail,
  PartnerSlugCheck,
  PartnerStatus,
  PartnerSummaryList,
} from '@books/shared';

import { apiFetch } from './client.js';

/** Partner firms (M44): the admin list and page, onboarding, and adding clients in bulk. */
const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

export async function listPartners(params: { page: number; pageSize: number; search: string }, signal?: AbortSignal): Promise<PartnerSummaryList> {
  const query = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize), sort: 'name:asc' });
  if (params.search.trim() !== '') query.set('search', params.search.trim());
  return partnerSummaryList.parse(await apiFetch<unknown>(`/admin/partners?${query.toString()}`, withSignal(signal)));
}

export async function getPartner(id: string, signal?: AbortSignal): Promise<PartnerDetail> {
  return partnerDetail.parse(await apiFetch<unknown>(`/admin/partners/${id}`, withSignal(signal)));
}

export async function checkPartnerSlug(slug: string, signal?: AbortSignal): Promise<PartnerSlugCheck> {
  return partnerSlugCheck.parse(await apiFetch<unknown>(`/admin/partners/slug-check?slug=${encodeURIComponent(slug)}`, withSignal(signal)));
}

export async function onboardPartner(body: OnboardPartnerBody): Promise<OnboardPartnerResult> {
  return onboardPartnerResult.parse(await apiFetch<unknown>('/admin/partners/onboard', { method: 'POST', body }));
}

export async function updatePartner(id: string, body: { name?: string; status?: PartnerStatus }): Promise<void> {
  await apiFetch<unknown>(`/partners/${id}`, { method: 'PATCH', body });
}

// --------------------------------------------------------------- clients

export async function bulkAddClients(firmId: string, body: BulkClientsBody): Promise<BulkClientsResult> {
  return bulkClientsResult.parse(await apiFetch<unknown>(`/ca-firms/${firmId}/clients/bulk`, { method: 'POST', body }));
}
