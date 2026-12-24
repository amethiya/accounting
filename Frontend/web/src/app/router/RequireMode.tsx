import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';

import { modeOf } from '../../shared/hooks/useActingContext.js';
import type { ActingMode } from '../../shared/hooks/useActingContext.js';
import { useSessionStore } from '../../shared/model/session.store.js';

export interface RequireModeProps {
  mode: Exclude<ActingMode, 'none'>;
  children: ReactNode;
}

/**
 * Mode guard (T-0603 D4): a practice-only screen in company mode, or the reverse, redirects to
 * the dashboard instead of rendering. Used together with `RequirePermission`; the shell shows
 * its skeleton while a context is still being synced, so this never judges a half-known mode.
 */
export function RequireMode({ mode, children }: RequireModeProps) {
  const current = useSessionStore((state) => modeOf(state.actingContext ?? state.resolvedContext));
  if (current !== mode) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}
