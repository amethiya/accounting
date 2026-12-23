import { roleCatalogue } from '@books/shared';
import type { CreateCustomRoleBody, RoleCatalogue, UpdateCustomRoleBody } from '@books/shared';

import { apiFetch } from './client.js';
import { scopeKey, scopeRequest } from './users.js';
import type { UsersScope } from './users.js';

/** M48 custom roles client. Every answer is the whole list. The shape is checked in dev and test builds only. */
function checked(raw: unknown, label: string): RoleCatalogue {
  if (import.meta.env.DEV) {
    const result = roleCatalogue.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/customRoles.ts: ${label} did not match the shared schema. ${result.error.message}`);
  }
  return raw as RoleCatalogue;
}

export async function getRoleCatalogue(scope: UsersScope, signal?: AbortSignal): Promise<RoleCatalogue> {
  const { prefix, options } = scopeRequest(scope);
  return checked(await apiFetch<unknown>(`${prefix}/roles`, { ...options, signal }), 'GET roles');
}

export async function createCustomRole(scope: UsersScope, body: CreateCustomRoleBody): Promise<RoleCatalogue> {
  const { prefix, options } = scopeRequest(scope);
  return checked(await apiFetch<unknown>(`${prefix}/roles`, { ...options, method: 'POST', body }), 'POST roles');
}

export async function updateCustomRole(scope: UsersScope, roleId: string, body: UpdateCustomRoleBody): Promise<RoleCatalogue> {
  const { prefix, options } = scopeRequest(scope);
  return checked(await apiFetch<unknown>(`${prefix}/roles/${roleId}`, { ...options, method: 'PUT', body }), 'PUT roles/:id');
}

export async function deleteCustomRole(scope: UsersScope, roleId: string): Promise<RoleCatalogue> {
  const { prefix, options } = scopeRequest(scope);
  return checked(await apiFetch<unknown>(`${prefix}/roles/${roleId}`, { ...options, method: 'DELETE' }), 'DELETE roles/:id');
}

/** Under `users`, so changing who has a role refreshes the counts, and changing a role refreshes the role pickers. */
export const customRoleKeys = { catalogue: (scope: UsersScope) => ['users', scopeKey(scope), 'role-catalogue'] as const };
