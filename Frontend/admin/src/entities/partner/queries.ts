import { useQuery, useQueryClient } from '@tanstack/react-query';

import { getPartner, listPartners } from '../../shared/api/index.js';

export const partnerKeys = {
  all: ['partners'] as const,
  list: (page: number, pageSize: number, search: string) => ['partners', 'list', page, pageSize, search] as const,
  detail: (id: string) => ['partners', 'detail', id] as const,
};

export function usePartnerList(params: { page: number; pageSize: number; search: string }, enabled = true) {
  return useQuery({
    queryKey: partnerKeys.list(params.page, params.pageSize, params.search),
    queryFn: ({ signal }) => listPartners(params, signal),
    enabled,
    retry: false,
  });
}

export function usePartnerDetail(id: string, enabled: boolean) {
  return useQuery({ queryKey: partnerKeys.detail(id), queryFn: ({ signal }) => getPartner(id, signal), enabled, retry: false });
}

/** After any write about a partner: counts and set-up steps all hang together. */
export function useInvalidatePartners(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: partnerKeys.all });
}
