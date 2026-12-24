import type { BrandDetail } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';

import { getBrand, listBrands, listPartnerOptions } from '../../../shared/api/index.js';
import type { BrandStatusFilter } from '../../../shared/api/index.js';

export const brandKeys = {
  all: ['branding'] as const,
  list: (status: BrandStatusFilter, q: string) => ['branding', 'list', status, q] as const,
  detail: (id: string) => ['branding', 'detail', id] as const,
  partners: ['branding', 'partners'] as const,
};

export function useBrandList(status: BrandStatusFilter, q: string) {
  return useQuery({ queryKey: brandKeys.list(status, q), queryFn: ({ signal }) => listBrands({ status, q }, signal), retry: false });
}

export function useBrandDetail(id: string) {
  return useQuery({ queryKey: brandKeys.detail(id), queryFn: ({ signal }) => getBrand(id, signal), retry: false, refetchOnWindowFocus: false });
}

export function usePartnerOptions(enabled: boolean) {
  return useQuery({ queryKey: brandKeys.partners, queryFn: ({ signal }) => listPartnerOptions(signal), enabled, retry: false });
}

/** After a write: store the fresh detail and drop the lists, which now show stale rows. */
export function applyBrandDetail(queryClient: QueryClient, detail: BrandDetail): void {
  queryClient.setQueryData(brandKeys.detail(detail.id), detail);
  void queryClient.invalidateQueries({ queryKey: ['branding', 'list'] });
}
