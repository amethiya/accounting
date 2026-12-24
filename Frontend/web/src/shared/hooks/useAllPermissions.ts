import { useSessionStore } from '../model/session.store.js';

/**
 * Fail-closed all-of permission check: true only when the session is authenticated and holds every
 * key in `permissions`. An empty list, an unknown key and no session all resolve to `false`.
 * UI convenience only; the server stays the authority (HANDOFF section 4.4).
 */
export function useAllPermissions(permissions: readonly string[]): boolean {
  return useSessionStore(
    (state) => state.status === 'authenticated' && permissions.length > 0 && permissions.every((key) => state.permissions.includes(key)),
  );
}
