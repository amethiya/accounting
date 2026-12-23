import { myPermissionsResponse, myScopeList } from '@books/shared';
import type { MyScopeEntry } from '@books/shared';

import type { AuthSuccess } from './auth.js';
import { apiFetch, scopeHeaderValue } from './client.js';

/** One place this person can work in the admin portal: the platform, or a partner. */
export type AdminScope = MyScopeEntry & { scopeType: 'platform' | 'partner' };

const isAdminScope = (scope: MyScopeEntry): scope is AdminScope => scope.scopeType === 'platform' || scope.scopeType === 'partner';

const authHeader = (result: AuthSuccess) => ({ Authorization: `Bearer ${result.accessToken}` });

/** `GET /me/scopes` for a login that is not in the session store yet. */
export async function listAdminScopes(result: AuthSuccess): Promise<AdminScope[]> {
  const raw = await apiFetch<unknown>('/me/scopes?pageSize=100', { headers: authHeader(result) });
  return myScopeList.parse(raw).data.filter(isAdminScope);
}

/** The same login, acting in `scope`, with the permissions the server applies there. */
export async function loginInScope(result: AuthSuccess, scope: AdminScope): Promise<AuthSuccess> {
  const header = scopeHeaderValue(scope);
  const raw = await apiFetch<unknown>('/me/permissions', { headers: { ...authHeader(result), ...(header ? { 'X-Scope': header } : {}) } });
  return { ...result, defaultScope: { scopeType: scope.scopeType, scopeId: scope.scopeId }, permissions: myPermissionsResponse.parse(raw).permissions };
}

/** Ends a login that turned out to have no place in this portal. */
export async function discardLogin(result: AuthSuccess): Promise<void> {
  await apiFetch<void>('/auth/logout', { method: 'POST', headers: authHeader(result) }).catch(() => undefined);
}
