import { Link, useLocation } from 'react-router-dom';

import { matchNavLeaf } from './navTree.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Breadcrumbs } from '../../shared/ui/index.js';
import type { BreadcrumbItem, BreadcrumbLinkProps } from '../../shared/ui/index.js';

function CrumbLink({ to, className, children }: BreadcrumbLinkProps) {
  return (
    <Link to={to} className={className}>
      {children}
    </Link>
  );
}

/** The crumb trail for the current URL (T-4005 D2), derived from the nav tree: "Section › Page". */
export function useBreadcrumbItems(): BreadcrumbItem[] {
  const { pathname } = useLocation();
  const { t } = useAppTranslation('shell');
  const match = matchNavLeaf(pathname);
  if (!match) return [];
  const items: BreadcrumbItem[] = [];
  // The flat Overview section would only repeat itself.
  if (match.section.flat !== true) items.push({ label: t(`nav.sections.${match.section.id}.label`) });
  items.push({ label: t(`nav.items.${match.leaf.id}`) });
  return items;
}

export function AppBreadcrumbs({ className }: { className?: string | undefined }) {
  const items = useBreadcrumbItems();
  // One step is only the page's own title again.
  if (items.length < 2) return null;
  return <Breadcrumbs items={items} linkComponent={CrumbLink} {...(className ? { className } : {})} />;
}
