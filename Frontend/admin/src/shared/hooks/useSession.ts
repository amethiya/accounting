import { useShallow } from 'zustand/react/shallow';

import { useSessionStore } from '../model/session.store.js';
import type { DefaultScope, SessionStatus, SessionUser } from '../model/session.store.js';

export interface SessionSnapshot {
  status: SessionStatus;
  user: SessionUser | null;
  defaultScope: DefaultScope | null;
  permissions: string[];
  activeCompanyId: string | null;
}

/**
 * Read the current session — identity and the advisory snapshot fields
 * (T-0208 decision #2). The server remains the authority (HANDOFF §4.4);
 * `status` reflects bootstrap/sign-in/sign-out, not a permission decision.
 *
 * `useShallow` is required here: the selector below builds a fresh object
 * every call, and without shallow comparison `useSyncExternalStore` (which
 * Zustand v5 is built on) sees a "new" snapshot on every render and loops.
 */
export function useSession(): SessionSnapshot {
  return useSessionStore(
    useShallow((state) => ({
      status: state.status,
      user: state.user,
      defaultScope: state.defaultScope,
      permissions: state.permissions,
      activeCompanyId: state.activeCompanyId,
    })),
  );
}
