import type { ReportKey } from '@books/shared';
import { Hourglass } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';

import { useReportCatalog, useReportCatalogItem } from '../../entities/report/index.js';
import { useAnyPermission } from '../../shared/hooks/useAnyPermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { usePageCopy } from '../../shared/lib/page-copy.js';
import { EmptyState, PageHeader, ReportErrorState, TabNav, TabNavItem, TableSkeleton } from '../../shared/ui/index.js';

export const OUTSTANDING_PATH = '/outstanding';

/** The tabs in order; each shows only when the report catalogue lists its report for this user (T-1725 D1, fail closed). */
const TABS = [
  { key: 'receivables', path: `${OUTSTANDING_PATH}/receivables`, label: 'receivables' },
  { key: 'payables', path: `${OUTSTANDING_PATH}/payables`, label: 'payables' },
  { key: 'due_dates', path: `${OUTSTANDING_PATH}/due-dates`, label: 'dueDates' },
] as const satisfies readonly { key: ReportKey; path: string; label: string }[];

/** The follow-ups tab (T-1727 D3) is not a report: it shows for anyone who can read a side's outstanding (route already needs reports.view). */
const FOLLOW_UPS_TAB = { key: 'follow_ups', path: `${OUTSTANDING_PATH}/follow-ups`, label: 'followUps' } as const;
type Tab = { key: string; path: string; label: 'receivables' | 'payables' | 'dueDates' | 'followUps' };

function useVisibleTabs(): Tab[] {
  const canFollowUps = useAnyPermission(['sales.view', 'purchase.view']);
  const receivables = useReportCatalogItem('receivables');
  const payables = useReportCatalogItem('payables');
  const dueDates = useReportCatalogItem('due_dates');
  const present: Record<(typeof TABS)[number]['key'], boolean> = {
    receivables: Boolean(receivables),
    payables: Boolean(payables),
    due_dates: Boolean(dueDates),
  };
  const reportTabs: Tab[] = TABS.filter((tab) => present[tab.key]);
  return canFollowUps ? [...reportTabs, FOLLOW_UPS_TAB] : reportTabs;
}

/** `/outstanding` lands on the first tab this user may open (T-1725 D1). */
export function OutstandingIndexRedirect() {
  const catalog = useReportCatalog();
  const tabs = useVisibleTabs();
  if (catalog.isLoading) return <TableSkeleton rows={6} columns={4} />;
  const first = tabs[0];
  return first ? <Navigate to={first.path} replace /> : <OutstandingNoAccess />;
}

function OutstandingNoAccess() {
  const { t } = useAppTranslation('reports');
  return <EmptyState title={t('outstanding.layout.noneTitle')} description={t('outstanding.layout.noneBody')} />;
}

/**
 * The Outstanding section frame (T-1725 D1): a page header with the section title and the tabs Receivables, Payables and
 * Due dates, each shown only when the catalogue lists that report. The tab pages render their own report header under it.
 */
export function OutstandingLayout() {
  const { t } = useAppTranslation('reports');
  const page = usePageCopy({ title: t('outstanding.layout.title'), description: t('outstanding.layout.description') });
  const { pathname } = useLocation();
  const catalog = useReportCatalog();
  const tabs = useVisibleTabs();

  let body: ReactNode;
  if (catalog.error) body = <ReportErrorState error={catalog.error} onRetry={() => void catalog.refetch()} what={t('outstanding.layout.title').toLowerCase()} />;
  else if (catalog.isLoading) body = <TableSkeleton rows={6} columns={4} />;
  else if (tabs.length === 0) body = <OutstandingNoAccess />;
  else body = <Outlet />;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Hourglass}
        title={page.title}
        description={page.description}
        tabs={
          tabs.length > 0 ? (
            <TabNav>
              {tabs.map((tab) => (
                <TabNavItem key={tab.key} asChild active={pathname.startsWith(tab.path)}>
                  <Link to={tab.path}>{t(`outstanding.layout.tabs.${tab.label}`)}</Link>
                </TabNavItem>
              ))}
            </TabNav>
          ) : undefined
        }
      />
      {body}
    </div>
  );
}

/** Wraps one tab: its report must be in the catalogue (the layout already waited for it), else the no-access state. */
export function OutstandingGate({ reportKey, children }: { reportKey: ReportKey; children: ReactNode }) {
  const { t } = useAppTranslation('reports');
  const item = useReportCatalogItem(reportKey);
  if (!item) return <EmptyState title={t('viewer.noAccess.title')} description={t('viewer.noAccess.body')} />;
  return <>{children}</>;
}
