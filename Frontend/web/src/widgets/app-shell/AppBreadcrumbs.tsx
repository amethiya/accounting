import { Link } from 'react-router-dom';

import { useBreadcrumbItems } from './useBreadcrumbItems.js';
import { Breadcrumbs } from '../../shared/ui/index.js';
import type { BreadcrumbLinkProps } from '../../shared/ui/index.js';

function CrumbLink({ to, className, children }: BreadcrumbLinkProps) {
  return (
    <Link to={to} className={className}>
      {children}
    </Link>
  );
}

/** Breadcrumbs for the topbar and for pages that want them in-page on mobile (`PageHeader.breadcrumbs`). */
export function AppBreadcrumbs({ className }: { className?: string | undefined }) {
  const items = useBreadcrumbItems();
  // One step is only the page's own title again.
  if (items.length < 2) return null;
  return <Breadcrumbs items={items} linkComponent={CrumbLink} {...(className ? { className } : {})} />;
}
