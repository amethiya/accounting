import type { UseQueryResult } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Alert, Button, EmptyState, PageContainer, PageHeader, Skeleton, TabNav, TabNavItem } from '../../shared/ui/index.js';

const TABS = { plans: '/plans', customers: '/plans/customers', bills: '/plans/bills', refer: '/plans/refer', settings: '/plans/settings', mine: '/plans/mine' } as const;

/** Who is selling here: the platform, a partner to its own clients (M43), or nobody. */
export function useSeller(): 'platform' | 'partner' | null {
  const scopeType = useSessionStore((s) => s.defaultScope?.scopeType);
  return scopeType === 'platform' || scopeType === 'partner' ? scopeType : null;
}

/** Header, tabs and the access check shared by every seller screen. The server refuses anyone else too. */
export function PlansFrame({ tab, title, action, children }: { tab: keyof typeof TABS; title?: string; action?: ReactNode; children: ReactNode }) {
  const { t } = useAppTranslation('plans');
  const allowed = usePermission('plans.view');
  const seller = useSeller();
  const header = (
    <PageHeader
      icon={Wallet}
      title={title ?? t(`page.${tab}.title`)}
      {...(title ? {} : { description: t(`page.${tab}.description`) })}
      {...(action ? { primaryAction: action } : {})}
      tabs={
        <TabNav role="navigation" aria-label={t('tabs.label')}>
          {(Object.keys(TABS) as (keyof typeof TABS)[]).filter((key) => key !== 'mine' || seller === 'partner').map((key) => (
            <TabNavItem key={key} asChild active={key === tab}>
              <Link to={TABS[key]}>{t(`tabs.${key}`)}</Link>
            </TabNavItem>
          ))}
        </TabNav>
      }
    />
  );
  if (!allowed || !seller || (tab === 'mine' && seller !== 'partner')) {
    return (
      <PageContainer width="wide">
        <PageHeader icon={Wallet} title={t('title')} />
        <EmptyState title={t('noAccess.title')} description={t('noAccess.description')} />
      </PageContainer>
    );
  }
  return (
    <PageContainer width="wide">
      {header}
      {children}
    </PageContainer>
  );
}

export function LoadFailed({ query }: { query: UseQueryResult<unknown> }) {
  const { t } = useAppTranslation('plans');
  return (
    <>
      <Alert tone="danger" title={t('loadFailed')} description={translateApiError(query.error)} />
      <div>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    </>
  );
}

export function CardsLoading() {
  const { t } = useAppTranslation('common');
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">{t('state.loading')}</span>
      <Skeleton className="h-48 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
