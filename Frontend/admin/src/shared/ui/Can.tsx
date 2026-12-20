import type { ReactNode } from 'react';

import { usePermission } from '../hooks/usePermission.js';

export interface CanProps {
  permission: string;
  children: ReactNode;
}

/**
 * Renders `children` only when the session holds `permission`; renders
 * nothing for an unknown key, a missing key, or no session — fail-closed per
 * HANDOFF §4.4. Convenience only: the server remains the sole authority, and
 * this component must never be described (in code or comment) as an access
 * control (T-0208's "Permission keys" section).
 */
export function Can({ permission, children }: CanProps) {
  const allowed = usePermission(permission);
  if (!allowed) {
    return null;
  }
  return <>{children}</>;
}
