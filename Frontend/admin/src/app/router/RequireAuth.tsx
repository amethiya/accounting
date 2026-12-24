import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { useSessionStore } from '../../shared/model/session.store.js';
import { Spinner } from '../../shared/ui/index.js';

export interface RequireAuthProps {
  children: ReactNode;
}

/**
 * The real auth gate (T-0208), replacing the pass-through placeholder.
 *
 * - `bootstrapping` → a neutral loading state (in practice `AuthProvider`
 *   already blocks rendering the router until this resolves, but this
 *   component stays correct in isolation too — see its test suite).
 * - `anonymous` → redirect to `/login`, remembering where the visitor was
 *   headed (`state.from`) so a successful sign-in returns them there, and
 *   any sign-out reason (e.g. "signed out on another device") so `/login`
 *   can show it.
 * - `authenticated` → render children.
 *
 * This gates rendering only. The server remains the sole permission
 * authority (HANDOFF §4.4) — nothing here is an access-control decision.
 */
export function RequireAuth({ children }: RequireAuthProps) {
  const status = useSessionStore((state) => state.status);
  const signOutReason = useSessionStore((state) => state.signOutReason);
  const location = useLocation();

  if (status === 'bootstrapping') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-muted">
        <Spinner />
      </div>
    );
  }

  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location, reason: signOutReason }} />;
  }

  return <>{children}</>;
}
