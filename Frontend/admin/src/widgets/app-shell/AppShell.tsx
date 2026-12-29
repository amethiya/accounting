import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';

import { AppBreadcrumbs } from './AppBreadcrumbs.js';
import { MobileNavSheet } from './MobileNavSheet.js';
import { matchNavLeaf } from './navTree.js';
import { Sidebar } from './Sidebar.js';
import { Topbar } from './Topbar.js';
import { useFeatureAccessContext } from './useFeatureAccessContext.js';
import { GuideDrawer, HowToUseButton, useCurrentFeature, useGuideStore } from '../../features/feature-guide/index.js';
import { resolveFeatureAccess, useFeatureRegistry } from '../../features/feature-search/index.js';
import { preloadNamespaces, useAppTranslation } from '../../shared/i18n/index.js';
import { requestFeatureSearch } from '../../shared/lib/feature-search-bus.js';
import { readSidebarCollapsed, writeSidebarCollapsed } from '../../shared/lib/nav-prefs.js';
import { DensityProvider, PageHeaderDefaultsContext, PageHeaderHelpContext, PageHeaderWhileLoading, PageSkeleton } from '../../shared/ui/index.js';

/**
 * Layout for every authenticated admin route (HANDOFF §4.3, T-4005). `lg` and above: the ink sidebar
 * (256px, or a 64px rail remembered per browser). Below `lg`: the same tree in a hamburger
 * `MobileNavSheet`. Density is comfortable (D9): low-volume admin screens. Renders `<Outlet />` so
 * widgets stays below pages in the FSD order; each page wraps itself in a `PageContainer`.
 */
export function AppShell() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => readSidebarCollapsed());
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { t } = useAppTranslation('shell');
  const { i18n } = useAppTranslation('featureSearch');
  const navigate = useNavigate();

  // The words of the other pages, ahead of time, so opening one waits for its data only.
  useEffect(() => void preloadNamespaces(), []);
  const navigationType = useNavigationType();

  // "How to use" (T-4107 D4): the registry loads once for the shell; the guide resolves the page's entry from the route.
  const access = useFeatureAccessContext();
  const registryState = useFeatureRegistry(true);
  const registry = registryState.status === 'ready' ? registryState.registry : undefined;
  const resolve = useCallback((entry: Parameters<typeof resolveFeatureAccess>[0]) => resolveFeatureAccess(entry, access), [access]);
  const current = useCurrentFeature(registry, location.pathname, resolve);
  const openGuide = useGuideStore((state) => state.open);
  const closeGuide = useGuideStore((state) => state.close);
  const language: 'en' | 'hi' = i18n.language.startsWith('hi') ? 'hi' : 'en';
  const currentFeatureId = current?.entry.id;
  const guideFeatureId = (location.state as { featureGuide?: unknown } | null)?.featureGuide;

  // Arriving from a search result with the guide requested: open it once, then clear the state so
  // Back and refresh do not reopen it.
  useEffect(() => {
    if (typeof guideFeatureId !== 'string') return;
    openGuide(guideFeatureId);
    void navigate(location.pathname + location.search, { replace: true, state: null });
  }, [guideFeatureId, openGuide, navigate, location.pathname, location.search]);

  // Browser Back or Forward leaves the panel behind: close it.
  useEffect(() => {
    if (navigationType === 'POP') closeGuide();
  }, [location.key, navigationType, closeGuide]);

  const help = useMemo(
    () => (currentFeatureId ? <HowToUseButton variant="header" onClick={() => openGuide(currentFeatureId)} /> : null),
    [currentFeatureId, openGuide],
  );
  const topbarHelp = currentFeatureId ? <HowToUseButton variant="topbar" onClick={() => openGuide(currentFeatureId)} /> : null;
  const currentFeature = current ? { id: current.entry.id, title: current.entry.text[language].title } : undefined;

  const currentText = current?.entry.text[language];
  const headerDefaults = useMemo(() => {
    const match = matchNavLeaf(location.pathname);
    // The name is known ahead only for the pages in the menu; a record's name comes with the record, and Home greets.
    const named = match && match.leaf.path === location.pathname && match.leaf.path !== '/';
    return {
      icon: match?.leaf.icon ?? match?.section.icon,
      path: <AppBreadcrumbs />,
      ...(named ? { title: currentText?.title ?? t(`nav.items.${match.leaf.id}`), description: currentText?.description } : {}),
    };
  }, [location.pathname, currentText, t]);

  function toggleCollapsed() {
    setCollapsed((value) => {
      writeSidebarCollapsed(!value);
      return !value;
    });
  }

  return (
    <DensityProvider value="comfortable">
      <div className="relative flex h-dvh overflow-hidden bg-background">
        <Sidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
        <MobileNavSheet open={mobileNavOpen} onOpenChange={setMobileNavOpen} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar onOpenNav={() => setMobileNavOpen(true)} help={topbarHelp} currentFeature={currentFeature} />
          <main className="relative flex-1 overflow-y-auto overscroll-contain bg-background px-4 pt-6 md:px-6">
            {/* No fade between pages: the header and the frames are there from the first moment. */}
            <div key={location.pathname} className="flex flex-col gap-6 pb-6">
              <PageHeaderDefaultsContext.Provider value={headerDefaults}>
                <PageHeaderHelpContext.Provider value={help}>
                  <PageHeaderWhileLoading />
                  <Suspense fallback={<PageSkeleton variant="list" />}>
                    <Outlet />
                  </Suspense>
                </PageHeaderHelpContext.Provider>
              </PageHeaderDefaultsContext.Provider>
            </div>
          </main>
        </div>
      </div>
      <GuideDrawer
        registry={registry}
        resolve={resolve}
        language={language}
        currentFeatureId={currentFeatureId}
        onSearchAll={requestFeatureSearch}
      />
    </DensityProvider>
  );
}
