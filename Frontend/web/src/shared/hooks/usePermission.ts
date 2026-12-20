import { useSessionStore } from '../model/session.store.js';

/**
 * Fail-closed permission check (HANDOFF §4.4). Reads the `permissions` array
 * returned by `/auth/login` and rehydrated from the advisory snapshot on
 * reload (T-0208 decision #2). An unknown key, a missing/falsy key, or no
 * active session all resolve to `false` — never rendered as available.
 *
 * This ticket enforces no permission key — enforcement is the server's. This
 * hook (and `<Can>`, which wraps it) is UI convenience only, never described
 * as access control (T-0208's "Permission keys" section).
 */
export function usePermission(permission: string | undefined | null): boolean {
  return useSessionStore((state) => {
    if (!permission) {
      return false;
    }
    if (state.status !== 'authenticated') {
      return false;
    }
    return state.permissions.includes(permission);
  });
}
