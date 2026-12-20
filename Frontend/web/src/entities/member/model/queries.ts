import type { InvitationListQuery, MemberListQuery } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { listAssignableRoles, listInvitations, listMembers, usersKeys } from '../../../shared/api/users.js';
import type { UsersScope } from '../../../shared/api/users.js';

export function useMembers(scope: UsersScope, query: Partial<MemberListQuery>, enabled = true) {
  return useQuery({
    queryKey: usersKeys.members(scope, query),
    queryFn: ({ signal }) => listMembers(scope, query, signal),
    placeholderData: (previous) => previous,
    enabled,
  });
}

export function useInvitations(scope: UsersScope, query: Partial<InvitationListQuery>, enabled = true) {
  return useQuery({
    queryKey: usersKeys.invitations(scope, query),
    queryFn: ({ signal }) => listInvitations(scope, query, signal),
    placeholderData: (previous) => previous,
    enabled,
  });
}

export function useAssignableRoles(scope: UsersScope, enabled = true) {
  return useQuery({
    queryKey: usersKeys.assignable(scope),
    queryFn: ({ signal }) => listAssignableRoles(scope, signal),
    staleTime: 60_000,
    enabled,
  });
}

/** Every users mutation refreshes the whole `['users']` subtree: a role change moves a row between filters and counts. */
export function useInvalidateUsers(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: usersKeys.all });
}
