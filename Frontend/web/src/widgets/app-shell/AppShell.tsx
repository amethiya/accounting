import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';

import { AppBreadcrumbs } from './AppBreadcrumbs.js';
import { ChunkErrorBoundary } from './ChunkErrorBoundary.js';
import { MobileNavSheet } from './MobileNavSheet.js';
import { matchNavLeaf } from './navTree.js';
import { PlanGate } from './PlanGate.js';
import { Sidebar } from './Sidebar.js';
import { SupportAccessNotice } from './SupportAccessNotice.js';
import { Topbar } from './Topbar.js';
import { useFeatureAccessContext } from './useFeatureAccessContext.js';
import { HowToUseButton, useCurrentFeature, useGuideStore } from '../../features/feature-guide/index.js';
import { resolveFeatureAccess, useFeatureRegistry } from '../../features/feature-search/index.js';
import { usePaperBesideStore } from '../../features/paper-beside/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { requestFeatureSearch } from '../../shared/lib/feature-search-bus.js';
import { readSidebarCollapsed, writeSidebarCollapsed } from '../../shared/lib/nav-prefs.js';
import { PageCopyContext } from '../../shared/lib/page-copy.js';
import { PageCrumbProvider } from '../../shared/lib/PageCrumbProvider.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { DensityProvider, PageContainer, PageHeaderDefaultsContext, PageHeaderHelpContext, PageSkeleton, Skeleton } from '../../shared/ui/index.js';
import { Ticker } from '../ticker/index.js';

/**
 * Layout for every authenticated route (HANDOFF §4.3 `widgets/`, T-4004). `lg` and above: the ink
 * sidebar (256px, or a 64px rail remembered per browser). Below `lg`: the same tree in a hamburger
 * `MobileNavSheet`. The page area has no fixed max width: until each area ticket picks its own
 * `PageContainer` width, content is wrapped at `wide`. Density follows the mode (Q-UI-02 A):
 * compact inside a practice, comfortable inside one company's books.
 */
const GuideDrawer = lazy(() =>
  import('../../features/feature-guide/ui/GuideDrawer.js').then((m) => ({ default: m.GuideDrawer })),
);

const PaperBeside = lazy(() => import('../../features/paper-beside/PaperBeside.js').then((m) => ({ default: m.PaperBeside })));

export function AppShell() {
  const location = useLocation();
  const { t } = useAppTranslation('common');
  const { i18n } = useAppTranslation('featureSearch');
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const { mode } = useActingContext();
  const syncing = useSessionStore((state) => state.contextStatus !== 'ready');
  // A customer's paper beside the page needs the room of the menu, so the menu folds while it is open.
  const paperBeside = usePaperBesideStore((state) => state.paper !== null);
  const [collapsed, setCollapsed] = useState(() => readSidebarCollapsed());
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // "How to use" (T-4105): the registry loads once for the shell; the guide resolves the page's entry from the route.
  const access = useFeatureAccessContext();
  const registryState = useFeatureRegistry(true);
  const registry = registryState.status === 'ready' ? registryState.registry : undefined;
  const resolve = useCallback((entry: Parameters<typeof resolveFeatureAccess>[0]) => resolveFeatureAccess(entry, access), [access]);
  const current = useCurrentFeature(registry, location.pathname, resolve);
  const openGuide = useGuideStore((state) => state.open);
  // The drawer loads the first time a guide opens, then stays mounted so it can animate closed.
  const openGuideId = useGuideStore((state) => state.featureId);
  const [guideLoaded, setGuideLoaded] = useState(false);
  useEffect(() => {
    if (openGuideId !== null) setGuideLoaded(true);
  }, [openGuideId]);
  const language: 'en' | 'hi' = i18n.language.startsWith('hi') ? 'hi' : 'en';
  const currentFeatureId = current?.entry.id;
  const guideFeatureId = (location.state as { featureGuide?: unknown } | null)?.featureGuide;

  // Arriving from a search result with the guide requested: open it once, then clear the state so
  // Back and refresh do not reopen it (D7).
  useEffect(() => {
    if (typeof guideFeatureId !== 'string') return;
    openGuide(guideFeatureId);
    void navigate(location.pathname + location.search, { replace: true, state: null });
  }, [guideFeatureId, openGuide, navigate, location.pathname, location.search]);

  // Browser Back or Forward leaves the panel behind: close it so history never lands on a stale guide.
  const closeGuide = useGuideStore((state) => state.close);
  useEffect(() => {
    if (navigationType === 'POP') closeGuide();
  }, [location.key, navigationType, closeGuide]);

  const help = useMemo(
    () => (currentFeatureId ? <HowToUseButton variant="header" onClick={() => openGuide(currentFeatureId)} /> : null),
    [currentFeatureId, openGuide],
  );
  const topbarHelp = currentFeatureId ? <HowToUseButton variant="topbar" onClick={() => openGuide(currentFeatureId)} /> : null;
  const currentFeature = current ? { id: current.entry.id, title: current.entry.text[language].title } : undefined;

  const headerDefaults = useMemo(() => {
    const match = matchNavLeaf(location.pathname);
    return { icon: match?.leaf.icon ?? match?.section.icon, path: <AppBreadcrumbs /> };
  }, [location.pathname]);
  const currentText = current?.entry.text[language];
  const pageCopy = useMemo(
    () => (currentText ? { title: currentText.title, description: currentText.description } : null),
    [currentText],
  );

  function toggleCollapsed() {
    setCollapsed((value) => {
      writeSidebarCollapsed(!value);
      return !value;
    });
  }

  return (
    <PageCrumbProvider>
      <DensityProvider value={mode === 'practice' ? 'compact' : 'comfortable'}>
        <div data-paper-beside={paperBeside} className="group/shell relative flex h-dvh overflow-hidden bg-background">
          <Sidebar collapsed={collapsed || paperBeside} onToggleCollapsed={toggleCollapsed} />
          <MobileNavSheet open={mobileNavOpen} onOpenChange={setMobileNavOpen} />
          <div className="flex min-w-0 flex-1 flex-col">
            <Topbar onOpenNav={() => setMobileNavOpen(true)} help={topbarHelp} currentFeature={currentFeature} />
            {syncing ? null : (
              // Its texts load on their own: the page never waits for them.
              <Suspense fallback={null}>
                <Ticker />
              </Suspense>
            )}
            <main className="relative flex-1 overflow-y-auto overscroll-contain bg-background px-4 pt-6 md:px-6">
              {/* Route content cross-fades (opacity only, no transform). Keyed by pathname so a
                  navigation replays it; the sidebar and topbar sit outside and never re-animate. */}
              <div key={location.pathname} className="pb-6 animate-in fade-in duration-fast ease-enter">
                <PageContainer width="wide">
                  {syncing ? (
                    // A switch is waiting for the server's permissions for the new context (T-0603 D3):
                    // nothing from the previous context renders, not even for a frame.
                    <div role="status" aria-busy="true" className="flex flex-col gap-4">
                      <span className="sr-only">{t('state.loading')}</span>
                      <Skeleton className="h-8 w-48" />
                      <Skeleton className="h-10 w-full max-w-md" />
                      <Skeleton className="h-64 w-full" />
                    </div>
                  ) : (
                    <PageHeaderDefaultsContext.Provider value={headerDefaults}>
                      <PageCopyContext.Provider value={pageCopy}>
                        <PageHeaderHelpContext.Provider value={help}>
                          <SupportAccessNotice />
                          {/* Keyed by pathname so a failed chunk offers a reload only until the next navigation. */}
                          <ChunkErrorBoundary key={location.pathname}>
                            <Suspense fallback={<PageSkeleton variant="list" />}>
                              <PlanGate path={location.pathname}>
                                <Outlet />
                              </PlanGate>
                            </Suspense>
                          </ChunkErrorBoundary>
                        </PageHeaderHelpContext.Provider>
                      </PageCopyContext.Provider>
                    </PageHeaderDefaultsContext.Provider>
                  )}
                </PageContainer>
              </div>
            </main>
          </div>
          {paperBeside && !syncing ? (
            <Suspense fallback={null}>
              <PaperBeside />
            </Suspense>
          ) : null}
        </div>
        {guideLoaded || openGuideId !== null ? (
          <Suspense fallback={null}>
            <GuideDrawer
              registry={registry}
              resolve={resolve}
              language={language}
              currentFeatureId={currentFeatureId}
              onSearchAll={requestFeatureSearch}
            />
          </Suspense>
        ) : null}
      </DensityProvider>
    </PageCrumbProvider>
  );
}
