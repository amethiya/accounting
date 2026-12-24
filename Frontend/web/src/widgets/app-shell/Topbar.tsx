import { Menu } from 'lucide-react';
import { lazy, Suspense, type ReactNode } from 'react';

import { BrandMark } from './BrandMark.js';
import { HeaderSearch } from './HeaderSearch.js';
import { NotificationBell } from './NotificationBell.js';
import { UserMenu } from './UserMenu.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Button } from '../../shared/ui/index.js';

const ActingContextSwitcher = lazy(() =>
  import('../../features/switch-acting-context/ui/ActingContextSwitcher.js').then((m) => ({ default: m.ActingContextSwitcher })),
);

export interface TopbarProps {
  /** Opens the below-`lg` `MobileNavSheet`. */
  onOpenNav: () => void;
  /** The "How to use this page" icon button, beside the search box (null when the page has no guide). */
  help?: ReactNode;
  /** The entry for the page on screen, handed to the palette for its "This page" group. */
  currentFeature?: { id: string; title: string } | undefined;
}

/**
 * The 56px topbar (T-4004 D7). Left: hamburger and logo below `lg`, then the one dropdown that says whose books are
 * open, then "Find anything". Right: page help, the alerts bell and the profile. The page's path sits in its header.
 * At 360px the row shows the hamburger, logo, switcher, search icon, bell and avatar and never scrolls sideways. Brand
 * name and logo come from the resolved brand, never a literal.
 */
export function Topbar({ onOpenNav, help, currentFeature }: TopbarProps) {
  const { t } = useAppTranslation('shell');
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface px-3 sm:gap-3 md:px-6">
      <div className="flex min-w-0 items-center gap-1 lg:hidden">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-ml-1 h-11 w-11 shrink-0"
          aria-label={t('topbar.openNavigation')}
          onClick={onOpenNav}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </Button>
        <BrandMark onInk logoOnly />
      </div>
      <Suspense fallback={<span className="h-9 w-36 shrink" />}>
        <ActingContextSwitcher />
      </Suspense>
      <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3 md:ml-0 md:flex-1">
        <div className="min-w-0 md:mr-auto">
          <HeaderSearch currentFeature={currentFeature} />
        </div>
        {help}
        {/* Its texts load on their own: the rest of the bar never waits for them. */}
        <Suspense fallback={<span className="h-9 w-9 shrink-0" />}>
          <NotificationBell />
        </Suspense>
        <UserMenu />
      </div>
    </header>
  );
}
