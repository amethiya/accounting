import { PRACTICE_CLIENT_FILTERS } from '@books/shared';
import type { PracticeClientFilter, PracticeClientSummaryRow } from '@books/shared';
import { AlertTriangle, BadgeIndianRupee, Briefcase, ClipboardCheck, FileWarning, LayoutList, ListTodo, MessagesSquare, Upload, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';

import { PRACTICE_STATEMENTS_PATH, usePracticeClientSummary } from '../../entities/practice-client/index.js';
import { useFirmId } from '../../entities/review-queue/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, Can, EmptyState, FilterBar, PageContainer, PageHeader, Pagination, Select, StatCard, cn, toast } from '../../shared/ui/index.js';
import { ClientBooksExportSheet } from '../../widgets/client-books-export/index.js';
import { PracticeClientTable } from '../../widgets/practice-client-table/index.js';

/** Each tile lists exactly the clients it counts. */
const TILES: { filter: PracticeClientFilter; icon: LucideIcon; urgent: boolean }[] = [
  { filter: 'attention', icon: AlertTriangle, urgent: true },
  { filter: 'gst_overdue', icon: BadgeIndianRupee, urgent: true },
  { filter: 'tasks_overdue', icon: ListTodo, urgent: true },
  { filter: 'review', icon: ClipboardCheck, urgent: false },
  { filter: 'requests', icon: MessagesSquare, urgent: false },
  { filter: 'statements_attention', icon: FileWarning, urgent: false },
];
const ALL = 'all';

export function PracticeOverviewPage() {
  const { t } = useAppTranslation(['clientOverview', 'practice']);
  const firmId = useFirmId();
  if (firmId === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <EmptyState icon={Briefcase} title={t('practice:clients.noFirm.title')} description={t('practice:clients.noFirm.body')} />
      </div>
    );
  }
  return <Overview firmId={firmId} />;
}

/**
 * `/practice/overview` (T-2621): every client in one table with the state of all their work, the ones that need attention
 * first. Filter, search, order and page live in the URL. It shows status and counts only, never a figure from a client's books.
 */
function Overview({ firmId }: { firmId: string }) {
  const { t } = useAppTranslation(['clientOverview', 'common']);
  const { switchToCompany, status: contextStatus } = useActingContext();
  const canExport = usePermission('exports.export');
  const canSeeTasks = usePermission('tasks.view');
  const canSeeStatements = usePermission('statement.view');
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show', 'order'], defaultPageSize: 50 });
  const show = PRACTICE_CLIENT_FILTERS.find((x) => x === params.filters.show) ?? null;
  const byName = params.filters.order === 'name';
  const query = usePracticeClientSummary(firmId, {
    page: params.page,
    pageSize: Math.min(params.pageSize, 100),
    ...(show ? { show } : {}),
    ...(byName ? { sort: 'name' as const } : {}),
    ...(params.search ? { search: params.search } : {}),
  });
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<PracticeClientSummaryRow | null>(null);

  const open = useCallback(
    async (row: PracticeClientSummaryRow, landing?: string) => {
      if (openingId !== null) return;
      setOpeningId(row.company.id);
      try {
        await switchToCompany(row.company.id, landing);
      } catch (error) {
        toast({ tone: 'danger', title: translateApiError(error) });
      } finally {
        setOpeningId(null);
      }
    },
    [openingId, switchToCompany],
  );
  const onOpen = useCallback((row: PracticeClientSummaryRow, landing?: string) => void open(row, landing), [open]);

  /** A part the caller may not see has no figure, so it gets no tile and no filter either. */
  const visible = (filter: PracticeClientFilter) =>
    filter === 'requests' || filter === 'tasks_overdue' ? canSeeTasks : filter === 'statements_attention' ? canSeeStatements : true;

  const data = query.data;
  const rows = data?.data ?? [];
  const setShow = (next: PracticeClientFilter | null) => params.setFilter('show', next);

  const emptyState =
    show !== null || params.search !== '' ? (
      <EmptyState
        variant="search"
        title={t('clientOverview:empty.filtered')}
        action={
          <Button type="button" variant="outline" onClick={params.clearFilters}>
            {t('common:actions.clearFilters')}
          </Button>
        }
      />
    ) : data?.visibility === 'assigned' ? (
      <EmptyState icon={Users} title={t('clientOverview:empty.assigned')} description={t('clientOverview:empty.assignedBody')} />
    ) : (
      <EmptyState
        icon={Users}
        title={t('clientOverview:empty.title')}
        description={t('clientOverview:empty.body')}
        action={
          <Button asChild>
            <Link to="/practice/clients">{t('clientOverview:empty.action')}</Link>
          </Button>
        }
      />
    );

  return (
    <PageContainer width="wide">
      <PageHeader
        icon={LayoutList}
        title={t('clientOverview:title')}
        description={t('clientOverview:description')}
        primaryAction={
          <Can permission="statement.create">
            <Button asChild>
              <Link to={PRACTICE_STATEMENTS_PATH}>
                <Upload aria-hidden="true" className="h-4 w-4" />
                {t('clientOverview:uploadStatements')}
              </Link>
            </Button>
          </Can>
        }
      />

      {query.isError && !data ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('clientOverview:what')} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {TILES.filter(({ filter }) => visible(filter)).map(({ filter, icon, urgent }) => {
              const count = data?.counts[filter];
              const active = show === filter;
              return (
                <StatCard
                  key={filter}
                  label={t(`clientOverview:show.${filter}`)}
                  icon={icon}
                  value={<span className={urgent && count ? 'text-danger' : undefined}>{count ?? '—'}</span>}
                  loading={!data}
                  onClick={() => setShow(active ? null : filter)}
                  className={active ? 'ring-2 ring-primary' : ''}
                />
              );
            })}
          </div>

          <FilterBar
            search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('clientOverview:search') }}
            chips={show ? [{ key: 'show', label: t(`clientOverview:show.${show}`), onRemove: () => setShow(null) }] : []}
            onClearAll={params.clearFilters}
            resultCount={data ? t('clientOverview:results', { count: data.total }) : undefined}
          >
            <div className="w-full md:w-60">
              <Select
                aria-label={t('clientOverview:filterLabel')}
                value={show ?? ALL}
                onValueChange={(next) => setShow(PRACTICE_CLIENT_FILTERS.find((x) => x === next) ?? null)}
                options={[
                  { value: ALL, label: t('clientOverview:show.all') },
                  ...PRACTICE_CLIENT_FILTERS.filter(visible).map((value) => ({ value, label: t(`clientOverview:show.${value}`) })),
                ]}
              />
            </div>
            <div className="w-full md:w-52">
              <Select
                aria-label={t('clientOverview:orderLabel')}
                value={byName ? 'name' : 'urgency'}
                onValueChange={(next) => params.setFilter('order', next === 'name' ? 'name' : null)}
                options={[
                  { value: 'urgency', label: t('clientOverview:order.urgency') },
                  { value: 'name', label: t('clientOverview:order.name') },
                ]}
              />
            </div>
          </FilterBar>

          <div
            className={cn(
              'overflow-hidden rounded-lg border border-border bg-surface shadow-card transition-opacity duration-fast ease-standard',
              query.isPlaceholderData && 'opacity-60',
            )}
            aria-busy={query.isPlaceholderData}
          >
            <PracticeClientTable
              rows={rows}
              loading={query.isPending}
              busy={openingId !== null || contextStatus === 'syncing'}
              openingId={openingId}
              onOpen={onOpen}
              onExport={canExport ? setExporting : undefined}
              emptyState={emptyState}
            />
          </div>
          {data?.visibility === 'assigned' && rows.length > 0 ? <p className="text-sm text-text-muted">{t('clientOverview:assignedOnly')}</p> : null}
          {rows.length > 0 && data ? (
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              totalPages={data.totalPages}
              onPageChange={params.setPage}
              onPageSizeChange={params.setPageSize}
            />
          ) : null}
        </>
      )}
      <ClientBooksExportSheet client={exporting} onClose={() => setExporting(null)} />
    </PageContainer>
  );
}
