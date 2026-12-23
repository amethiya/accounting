import { CrumbLink } from './CrumbLink.js';
import { useBreadcrumbItems } from './useBreadcrumbItems.js';
import { Breadcrumbs } from '../../shared/ui/index.js';

/** Breadcrumbs for the topbar and for pages that want them in-page on mobile (`PageHeader.breadcrumbs`). */
export function AppBreadcrumbs({ className }: { className?: string | undefined }) {
  const items = useBreadcrumbItems();
  // One step is only the page's own title again.
  if (items.length < 2) return null;
  return <Breadcrumbs items={items} linkComponent={CrumbLink} {...(className ? { className } : {})} />;
}
