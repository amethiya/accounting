import { useSessionStore } from '../model/session.store.js';

/**
 * Fail-closed any-of permission check: true when the session is authenticated and holds at least
 * one of `permissions`. An empty list, unknown keys and no session all resolve to `false`.
 * UI convenience only; the server stays the authority (HANDOFF section 4.4).
 */
export function useAnyPermission(permissions: readonly string[]): boolean {
  return useSessionStore((state) => state.status === 'authenticated' && permissions.some((key) => state.permissions.includes(key)));
}
