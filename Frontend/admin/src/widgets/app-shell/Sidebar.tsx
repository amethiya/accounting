import { ChevronsLeft, ChevronsRight, LayoutGrid } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

import { BrandMark } from './BrandMark.js';
import { NavList } from './NavList.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { PoweredBy, Tooltip, cn } from '../../shared/ui/index.js';

export interface SidebarProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

/**
 * The ink sidebar for `lg` and above (T-4005 D4). 256px expanded, 64px rail. Brand block on top, the
 * job-grouped `NavList` in the middle, the collapse toggle in the footer. Hidden entirely below `lg`,
 * where `MobileNavSheet` renders the same tree. Only sidebar tokens are used here.
 */
export function Sidebar({ collapsed, onToggleCollapsed }: SidebarProps) {
  const { t } = useAppTranslation('shell');
  const { pathname } = useLocation();
  const featuresActive = pathname === '/features';
  const featuresLabel = t('sidebar.allFeatures');
  const featuresLink = (
    <Link
      to="/features"
      aria-label={featuresLabel}
      aria-current={featuresActive ? 'page' : undefined}
      className={cn(
        'flex h-9 w-full items-center gap-3 rounded-md text-sm text-sidebar-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-foreground',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar',
        collapsed ? 'justify-center' : 'px-3',
        featuresActive && 'bg-sidebar-active text-sidebar-active-foreground',
      )}
    >
      <LayoutGrid className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      {collapsed ? null : <span>{featuresLabel}</span>}
    </Link>
  );
  const toggleLabel = collapsed ? t('sidebar.expandLabel') : t('sidebar.collapseLabel');
  const toggle = (
    <button
      type="button"
      onClick={onToggleCollapsed}
      aria-label={toggleLabel}
      aria-expanded={!collapsed}
      className={cn(
        'flex h-9 w-full items-center gap-3 rounded-md text-sm text-sidebar-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-foreground',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar',
        collapsed ? 'justify-center' : 'px-3',
      )}
    >
      {collapsed ? (
        <ChevronsRight className="h-[18px] w-[18px]" aria-hidden="true" />
      ) : (
        <>
          <ChevronsLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          <span>{t('sidebar.collapse')}</span>
        </>
      )}
    </button>
  );
  return (
    <aside
      className={cn(
        'hidden h-full shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] lg:flex',
        collapsed ? 'w-16' : 'w-64',
      )}
    >
      <div className={cn('flex h-14 shrink-0 items-center border-b border-sidebar-border', collapsed ? 'justify-center' : 'px-4')}>
        <BrandMark onInk adminChip logoOnly={collapsed} nameClassName="text-sidebar-foreground" />
      </div>
      <nav className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-none p-2 pt-3" aria-label={t('nav.primaryLabel')}>
        <NavList collapsed={collapsed} />
      </nav>
      <div className="flex shrink-0 flex-col gap-1 border-t border-sidebar-border p-2">
        {collapsed ? (
          <Tooltip content={featuresLabel} side="right">
            {featuresLink}
          </Tooltip>
        ) : (
          featuresLink
        )}
        {collapsed ? (
          <Tooltip content={toggleLabel} side="right">
            {toggle}
          </Tooltip>
        ) : (
          toggle
        )}
        {collapsed ? null : <PoweredBy className="px-3 pt-1" />}
      </div>
    </aside>
  );
}
