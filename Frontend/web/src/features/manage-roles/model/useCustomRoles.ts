import type { CustomRoleBody } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { createCustomRole, customRoleKeys, deleteCustomRole, getRoleCatalogue, updateCustomRole } from '../../../shared/api/customRoles.js';
import { usersKeys } from '../../../shared/api/users.js';
import type { UsersScope } from '../../../shared/api/users.js';

export function useRoleCatalogue(scope: UsersScope) {
  return useQuery({ queryKey: customRoleKeys.catalogue(scope), queryFn: ({ signal }) => getRoleCatalogue(scope, signal) });
}

export interface SaveRoleInput {
  /** Null to create. */
  target: { id: string; version: number } | null;
  basedOnRoleId: string | null;
  body: CustomRoleBody;
}

/** Success and failure both refresh everything about people and roles: a refusal usually means the list was out of date. */
export function useSaveRole(scope: UsersScope) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ target, basedOnRoleId, body }: SaveRoleInput) =>
      target ? updateCustomRole(scope, target.id, { ...body, expectedVersion: target.version }) : createCustomRole(scope, { ...body, basedOnRoleId }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: usersKeys.all }),
  });
}

export function useDeleteRole(scope: UsersScope) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (roleId: string) => deleteCustomRole(scope, roleId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: usersKeys.all }),
  });
}
