import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

export const DRILL_LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export interface DrillLinkProps {
  to: string;
  /** The module's `view` key; without it (or while unknown) the text shows without a link (fail closed). */
  permission: string;
  /** Further keys that must all be held too (e.g. the profit-figure keys); fail closed. */
  allOf?: readonly string[];
  children: ReactNode;
}

/** A drill-down link to a document or master that only renders as a link when the user may open the screen (T-1723 D4). */
export function DrillLink({ to, permission, allOf, children }: DrillLinkProps) {
  const allowed = usePermission(permission);
  const allowedAll = useAllPermissions(allOf ?? []);
  if (!allowed || !allowedAll) return <span>{children}</span>;
  return (
    <Link to={to} className={DRILL_LINK_CLASS}>
      {children}
    </Link>
  );
}
