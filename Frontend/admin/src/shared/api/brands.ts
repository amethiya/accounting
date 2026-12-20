import { brandDetail, brandListResponse } from '@books/shared';
import type {
  BrandAssetKind,
  BrandAssignRequest,
  BrandCreateRequest,
  BrandDetail,
  BrandListResponse,
  BrandUpdateRequest,
  BrandValidateResponse,
} from '@books/shared';
import { z } from 'zod';

import { apiFetch } from './client.js';

export type BrandStatusFilter = 'active' | 'archived' | 'all';

/** `GET /api/v1/branding/brands` (T-2301): the brands the caller can see. */
export async function listBrands(params: { status: BrandStatusFilter; q?: string }, signal?: AbortSignal): Promise<BrandListResponse> {
  const query = new URLSearchParams({ status: params.status });
  if (params.q && params.q.trim() !== '') query.set('q', params.q.trim());
  const raw = await apiFetch<unknown>(`/branding/brands?${query.toString()}`, signal ? { signal } : {});
  return brandListResponse.parse(raw);
}

export async function getBrand(id: string, signal?: AbortSignal): Promise<BrandDetail> {
  const raw = await apiFetch<unknown>(`/branding/brands/${id}`, signal ? { signal } : {});
  return brandDetail.parse(raw);
}

export async function createBrand(body: BrandCreateRequest): Promise<BrandDetail> {
  return brandDetail.parse(await apiFetch<unknown>('/branding/brands', { method: 'POST', body }));
}

export async function updateBrand(id: string, body: BrandUpdateRequest): Promise<BrandDetail> {
  return brandDetail.parse(await apiFetch<unknown>(`/branding/brands/${id}`, { method: 'PUT', body }));
}

export async function assignBrand(id: string, body: BrandAssignRequest): Promise<BrandDetail> {
  return brandDetail.parse(await apiFetch<unknown>(`/branding/brands/${id}/assign`, { method: 'POST', body }));
}

export async function archiveBrand(id: string, version: number): Promise<BrandDetail> {
  return brandDetail.parse(await apiFetch<unknown>(`/branding/brands/${id}/archive`, { method: 'POST', body: { version } }));
}

export async function restoreBrand(id: string, version: number): Promise<BrandDetail> {
  return brandDetail.parse(await apiFetch<unknown>(`/branding/brands/${id}/restore`, { method: 'POST', body: { version } }));
}

export async function uploadBrandAsset(id: string, kind: BrandAssetKind, file: File): Promise<BrandDetail> {
  const form = new FormData();
  form.append('file', file);
  return brandDetail.parse(await apiFetch<unknown>(`/branding/brands/${id}/${kind}`, { method: 'PUT', body: form }));
}

export async function removeBrandAsset(id: string, kind: BrandAssetKind): Promise<BrandDetail> {
  return brandDetail.parse(await apiFetch<unknown>(`/branding/brands/${id}/${kind}`, { method: 'DELETE' }));
}

export async function validateBrand(brand: unknown): Promise<BrandValidateResponse> {
  return apiFetch<BrandValidateResponse>('/branding/brands/validate', { method: 'POST', body: { brand } });
}

const partnerPickerResponse = z.object({ data: z.array(z.object({ id: z.string().uuid(), name: z.string(), slug: z.string() })) });

export type PartnerOption = z.infer<typeof partnerPickerResponse>['data'][number];

/** `GET /api/v1/partners` (T-0209): partners the caller can reach, for the assignment pickers. */
export async function listPartnerOptions(signal?: AbortSignal): Promise<PartnerOption[]> {
  const raw = await apiFetch<unknown>('/partners?pageSize=200&sort=name:asc', signal ? { signal } : {});
  return partnerPickerResponse.parse(raw).data;
}
