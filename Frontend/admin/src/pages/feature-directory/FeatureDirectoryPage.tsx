import { LayoutGrid, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { AdminTab } from './AdminTab.js';
import { CoverageTab } from './CoverageTab.js';
import { UserGuidesTab } from './UserGuidesTab.js';
import { useReferenceRegistry } from '../../features/feature-search/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { requestFeatureSearch } from '../../shared/lib/feature-search-bus.js';
import { Button, Card, CardSkeleton, EmptyState, PageHeader, TabNav, TabNavItem } from '../../shared/ui/index.js';

const TABS = ['admin', 'user', 'coverage'] as const;
type TabId = (typeof TABS)[number];

function parseTab(value: string | null): TabId {
  return TABS.find((tab) => tab === value) ?? 'admin';
}

/**
 * "All features" (T-4108): the admin feature directory, a read-only reference of every user-portal
 * guide for support staff, and a registry coverage view. The tab lives in the URL (`?tab=`).
 */
export function FeatureDirectoryPage() {
  const [attempt, setAttempt] = useState(0);
  return <DirectoryBody key={attempt} onRetry={() => setAttempt((n) => n + 1)} />;
}

function DirectoryBody({ onRetry }: { onRetry: () => void }) {
  const { t, i18n } = useAppTranslation('featureSearch');
  const [params] = useSearchParams();
  const tab = parseTab(params.get('tab'));
  const state = useReferenceRegistry();
  const language: 'en' | 'hi' = i18n.language.startsWith('hi') ? 'hi' : 'en';

  const header = (
    <PageHeader
      icon={LayoutGrid}
      title={t('directory.title')}
      description={t('directory.description')}
      primaryAction={
        <Button type="button" onClick={requestFeatureSearch}>
          <Search className="h-4 w-4" aria-hidden="true" />
          {t('directory.searchButton')}
        </Button>
      }
      tabs={
        <nav aria-label={t('directory.tabsLabel')}>
          <TabNav>
            {TABS.map((id) => (
              <TabNavItem key={id} asChild active={tab === id}>
                <Link to={{ search: id === 'admin' ? '' : `?tab=${id}` }} replace>
                  {t(`directory.tabs.${id}`)}
                </Link>
              </TabNavItem>
            ))}
          </TabNav>
        </nav>
      }
    />
  );

  let body: React.ReactNode;
  if (state.status === 'loading') {
    body = (
      <div role="status" aria-label={t('directory.loading')} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <CardSkeleton key={i} className="h-32" />
        ))}
      </div>
    );
  } else if (state.status === 'error') {
    body = (
      <Card>
        <EmptyState
          title={t('directory.loadError')}
          description={t('directory.loadErrorHint')}
          action={
            <Button type="button" onClick={onRetry}>
              {t('directory.retry')}
            </Button>
          }
        />
      </Card>
    );
  } else if (tab === 'admin') {
    body = <AdminTab registry={state.registry} language={language} />;
  } else if (tab === 'user') {
    body = <UserGuidesTab registry={state.registry} uiLanguage={language} />;
  } else {
    body = <CoverageTab registry={state.registry} language={language} />;
  }

  return (
    <div className="flex flex-col gap-6">
      {header}
      {body}
    </div>
  );
}
