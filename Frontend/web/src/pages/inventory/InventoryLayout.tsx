import { Boxes, Plus } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';

import { useDocumentDefaults, useFeatureOn } from '../../entities/company-settings/index.js';
import { useInventorySummary } from '../../entities/stock/index.js';
import { useBatchesOn } from '../../features/pick-lots/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation, useInventoryTranslation } from '../../shared/i18n/index.js';
import { usePageCopy } from '../../shared/lib/page-copy.js';
import { Button, Can, CanAny, EmptyState, PageHeader, PageSkeleton, TabNav, TabNavItem, TableSkeleton } from '../../shared/ui/index.js';

/** The same address with the New item drawer open, keeping the list's search and filters. */
function withNewPanel(params: URLSearchParams): string {
  const next = new URLSearchParams(params);
  next.set('panel', 'new');
  return next.toString();
}

/**
 * The Inventory section frame (T-1207 D1): header and sub-nav tabs, each shown only when its
 * condition holds. Godowns and Transfers appear only when the company has multiple godowns on; Stock, Adjustments
 * and Items are always there for `inventory.view` holders (T-1208 added Transfers and Adjustments).
 * When inventory is switched off for the company the route shows an empty state, with a Settings
 * link for `settings.edit` holders. `/inventory` itself lands on Stock.
 */
export function InventoryLayout() {
  const { t } = useInventoryTranslation();
  const page = usePageCopy({ title: t('inventory:page.title'), description: t('inventory:page.description') });
  const { t: tMasters } = useAppTranslation('masters');
  const newItemLabel = tMasters('item.action.new');
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const summary = useInventorySummary();
  const batchesOn = useBatchesOn();
  const barcodesOn = useFeatureOn('barcodes');
  const packingOn = useFeatureOn('packing_material');
  const switchesKnown = useDocumentDefaults().data !== undefined;
  const canEditSettings = usePermission('settings.edit');
  const canSeeValues = usePermission('accounting.view');

  if (pathname === '/inventory' || pathname === '/inventory/') {
    return <Navigate to="/inventory/stock" replace />;
  }

  if (summary.data && !summary.data.inventoryEnabled) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader icon={Boxes} title={page.title} description={page.description} />
        <EmptyState
          title={t('inventory:disabled.title')}
          description={t('inventory:disabled.body')}
          action={
            canEditSettings ? (
              <Button asChild>
                <Link to="/settings/features">{t('inventory:disabled.openSettings')}</Link>
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  const multiGodown = summary.data?.multiGodown === true;
  const tabs = ([
    { path: '/inventory/stock', key: 'stock', show: true },
    { path: '/inventory/transfers', key: 'transfers', show: multiGodown },
    { path: '/inventory/adjustments', key: 'adjustments', show: true },
    { path: '/inventory/counts', key: 'counts', show: true },
    { path: '/inventory/batches', key: 'batches', show: batchesOn },
    { path: '/inventory/barcodes', key: 'barcodes', show: barcodesOn },
    { path: '/inventory/packing', key: 'packing', show: packingOn },
    { path: '/inventory/items', key: 'items', show: true },
    { path: '/inventory/godowns', key: 'godowns', show: multiGodown },
    // T-1724 D1: the stock reports, for every `inventory.view` holder (this layout's own gate); the tab lands on Low stock, which needs no `accounting.view`.
    { path: '/inventory/reports', key: 'reports', show: true, to: '/inventory/reports/low-stock' },
  ] as const).filter((tab) => tab.show);

  // A deep link to Godowns or Transfers while multiple godowns are off lands on Stock rather than an empty page.
  if ((pathname.startsWith('/inventory/godowns') || pathname.startsWith('/inventory/transfers')) && summary.data && !multiGodown) {
    return <Navigate to="/inventory/stock" replace />;
  }

  // The same for Batches, Barcodes and Packing, which the server refuses while they are off.
  const offLimits = (pathname.startsWith('/inventory/batches') && !batchesOn) || (pathname.startsWith('/inventory/barcodes') && !barcodesOn) || (pathname.startsWith('/inventory/packing') && !packingOn);
  if (offLimits && switchesKnown) return <Navigate to="/inventory/stock" replace />;

  // A document's own page draws its own title band.
  if (/^\/inventory\/(adjustments|transfers)\/./.test(pathname)) return summary.isPending ? <PageSkeleton variant="detail" /> : <Outlet />;

  // One primary action per view, by tab and permission (T-4012 D1); on the list pages only, not on an entry or detail page.
  const primary =
    pathname === '/inventory/transfers' ? 'transfer' : pathname === '/inventory/adjustments' ? 'adjustment' : null;

  // The Reports sub-links: summary and godown-wise are the existing Stock views; Valuation only with `accounting.view`.
  const reportLinks = ([
    { key: 'summary', to: '/inventory/stock', show: true, active: false },
    { key: 'godown', to: '/inventory/stock?view=godown', show: multiGodown, active: false },
    { key: 'valuation', to: '/inventory/reports/valuation', show: canSeeValues, active: pathname.startsWith('/inventory/reports/valuation') },
    { key: 'lowStock', to: '/inventory/reports/low-stock', show: true, active: pathname.startsWith('/inventory/reports/low-stock') },
    { key: 'speed', to: '/inventory/reports/speed', show: true, active: pathname.startsWith('/inventory/reports/speed') },
  ] as const).filter((link) => link.show);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Boxes}
        title={page.title}
        description={page.description}
        {...(primary
          ? {
              primaryAction: (
                <Can permission="inventory.create">
                  <Button asChild>
                    <Link to={primary === 'transfer' ? '/inventory/transfers/new' : '/inventory/adjustments/new'}>
                      <Plus aria-hidden="true" className="h-4 w-4" />
                      {t(`inventory:docs.list.new.${primary}`)}
                    </Link>
                  </Button>
                </Can>
              ),
            }
          : pathname === '/inventory/items'
            ? {
                primaryAction: (
                  <CanAny permissions={['masters.create', 'inventory.create']}>
                    <Button asChild>
                      <Link to={{ search: withNewPanel(params) }}>
                        <Plus aria-hidden="true" className="h-4 w-4" />
                        {newItemLabel}
                      </Link>
                    </Button>
                  </CanAny>
                ),
              }
            : {})}
        tabs={
          <TabNav>
            {tabs.map((tab) => (
              <TabNavItem key={tab.path} asChild active={pathname.startsWith(tab.path)}>
                <Link to={'to' in tab ? tab.to : tab.path}>{t(`inventory:nav.${tab.key}`)}</Link>
              </TabNavItem>
            ))}
          </TabNav>
        }
      />
      {pathname.startsWith('/inventory/reports') ? (
        <nav aria-label={t('inventory:reports.nav.label')} className="flex flex-wrap gap-2">
          {reportLinks.map((link) => (
            <Link
              key={link.key}
              to={link.to}
              aria-current={link.active ? 'page' : undefined}
              className={`rounded-full border px-3 py-1 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                link.active ? 'border-primary bg-primary-subtle text-primary' : 'border-border bg-surface text-text-muted hover:bg-surface-muted'
              }`}
            >
              {t(`inventory:reports.nav.${link.key}`)}
            </Link>
          ))}
        </nav>
      ) : null}
      {summary.isPending ? <TableSkeleton /> : <Outlet />}
    </div>
  );
}
