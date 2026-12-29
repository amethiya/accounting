import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import { AllFeaturesLink } from './AllFeaturesLink.js';
import { BrandMark } from './BrandMark.js';
import { NavList } from './NavList.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { PoweredBy, Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '../../shared/ui/index.js';

export interface MobileNavSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Below `lg` the persistent `Sidebar` is not rendered; this left `Sheet` holds the same tree on the
 * same ink surface (T-4004 D5). Groups collapse as in the sidebar, and the sheet closes on every
 * navigation, including the browser back button.
 */
export function MobileNavSheet({ open, onOpenChange }: MobileNavSheetProps) {
  const location = useLocation();
  const { t } = useAppTranslation('shell');
  const previousPath = useRef(location.pathname);

  useEffect(() => {
    if (location.pathname !== previousPath.current) {
      previousPath.current = location.pathname;
      onOpenChange(false);
    }
  }, [location.pathname, onOpenChange]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="flex w-72 flex-col gap-0 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground md:w-72 lg:w-72"
      >
        <div className="flex h-14 shrink-0 items-center border-b border-sidebar-border px-4">
          <SheetTitle className="sr-only">{t('nav.mobileTitle')}</SheetTitle>
          <SheetDescription className="sr-only">{t('nav.mobileDescription')}</SheetDescription>
          <BrandMark onInk nameClassName="text-sidebar-foreground" />
          <SheetClose
            aria-label={t('nav.closeNavigation')}
            className="ml-auto flex h-11 w-11 items-center justify-center rounded-md text-sidebar-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </SheetClose>
        </div>
        <nav aria-label={t('nav.primaryLabel')} className="flex-1 overflow-y-auto scrollbar-none p-2 pt-3">
          <NavList onNavigate={() => onOpenChange(false)} />
        </nav>
        <div className="shrink-0 border-t border-sidebar-border p-2">
          <AllFeaturesLink onNavigate={() => onOpenChange(false)} />
          <PoweredBy className="px-3 pt-2" />
        </div>
      </SheetContent>
    </Sheet>
  );
}
