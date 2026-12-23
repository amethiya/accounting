import { useQuery, useQueryClient } from '@tanstack/react-query';

import { listAssignableRoles, listInvitations, listMembers } from '../../shared/api/index.js';

/** `team` is the API path of a team: see `shared/api/people.ts`. */
export function useTeamMembers(team: string) {
  return useQuery({ queryKey: ['people', team, 'members'] as const, queryFn: ({ signal }) => listMembers(team, signal), retry: false });
}

export function usePendingInvitations(team: string) {
  return useQuery({ queryKey: ['people', team, 'invitations'] as const, queryFn: ({ signal }) => listInvitations(team, signal), retry: false });
}

export function useAssignableRoles(team: string) {
  return useQuery({ queryKey: ['people', team, 'roles'] as const, queryFn: ({ signal }) => listAssignableRoles(team, signal), retry: false });
}

export function useInvalidatePeople(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['people'] });
}
