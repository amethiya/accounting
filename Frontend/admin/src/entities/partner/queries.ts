import { useQuery, useQueryClient } from '@tanstack/react-query';

import { getPartner, listPartnerInvitations, listPartnerMembers, listPartnerRoles, listPartners } from '../../shared/api/index.js';

export const partnerKeys = {
  all: ['partners'] as const,
  list: (page: number, pageSize: number, search: string) => ['partners', 'list', page, pageSize, search] as const,
  detail: (id: string) => ['partners', 'detail', id] as const,
  members: (id: string) => ['partners', 'members', id] as const,
  invitations: (id: string) => ['partners', 'invitations', id] as const,
  roles: (id: string) => ['partners', 'roles', id] as const,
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

export function usePartnerMembers(id: string) {
  return useQuery({ queryKey: partnerKeys.members(id), queryFn: ({ signal }) => listPartnerMembers(id, signal), retry: false });
}

export function usePartnerInvitations(id: string) {
  return useQuery({ queryKey: partnerKeys.invitations(id), queryFn: ({ signal }) => listPartnerInvitations(id, signal), retry: false });
}

export function usePartnerRoles(id: string, enabled: boolean) {
  return useQuery({ queryKey: partnerKeys.roles(id), queryFn: ({ signal }) => listPartnerRoles(id, signal), enabled, retry: false });
}

/** After any write about a partner: people, counts and set-up steps all hang together. */
export function useInvalidatePartners(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: partnerKeys.all });
}
