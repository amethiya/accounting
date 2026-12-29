import { LayoutGrid } from 'lucide-react';
import { Link, useMatch } from 'react-router-dom';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { Tooltip, cn } from '../../shared/ui/index.js';

export const ALL_FEATURES_ROUTE = '/features';

export interface AllFeaturesLinkProps {
  collapsed?: boolean;
  onNavigate?: () => void;
}

/** The sidebar footer link to the "All features" directory (T-4106 D5); an icon with a tooltip in the collapsed rail. */
export function AllFeaturesLink({ collapsed = false, onNavigate }: AllFeaturesLinkProps) {
  const { t } = useAppTranslation('shell');
  const label = t('sidebar.allFeatures');
  const active = useMatch({ path: ALL_FEATURES_ROUTE, end: false }) !== null;
  const link = (
    <Link
      to={ALL_FEATURES_ROUTE}
      onClick={onNavigate}
      aria-label={collapsed ? label : undefined}
      aria-current={active ? 'page' : undefined}
      // A plain string: the tooltip joins class names, so a function here would lose every one of them.
      className={cn(
        'flex h-9 w-full items-center gap-3 rounded-md text-sm transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar',
        active ? 'bg-sidebar-hover text-sidebar-foreground' : 'text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-foreground',
        collapsed ? 'justify-center' : 'px-3',
      )}
    >
      <LayoutGrid className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      {collapsed ? null : <span>{label}</span>}
    </Link>
  );
  return collapsed ? (
    <Tooltip content={label} side="right">
      {link}
    </Tooltip>
  ) : (
    link
  );
}
