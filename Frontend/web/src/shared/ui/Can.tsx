import type { ReactNode } from 'react';

import { useAllPermissions } from '../hooks/useAllPermissions.js';
import { useAnyPermission } from '../hooks/useAnyPermission.js';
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

export interface CanAnyProps {
  permissions: readonly string[];
  children: ReactNode;
}

/** Like `Can`, for a control any one of several keys opens. Fail-closed: an empty list renders nothing. */
export function CanAny({ permissions, children }: CanAnyProps) {
  const allowed = useAnyPermission(permissions);
  if (!allowed) {
    return null;
  }
  return <>{children}</>;
}

export interface CanAllProps {
  permissions: readonly string[];
  children: ReactNode;
}

/** Like `Can`, for a control that needs every one of several keys. Fail-closed: an empty list renders nothing. */
export function CanAll({ permissions, children }: CanAllProps) {
  const allowed = useAllPermissions(permissions);
  if (!allowed) {
    return null;
  }
  return <>{children}</>;
}
