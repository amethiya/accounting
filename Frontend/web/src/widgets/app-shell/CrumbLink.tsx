import { Link } from 'react-router-dom';

import type { BreadcrumbLinkProps } from '../../shared/ui/index.js';

/** The app's own link inside a breadcrumb. */
export function CrumbLink({ to, className, children }: BreadcrumbLinkProps) {
  return (
    <Link to={to} className={className}>
      {children}
    </Link>
  );
}
