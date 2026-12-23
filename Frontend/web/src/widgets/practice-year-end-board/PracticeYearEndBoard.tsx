import { PRACTICE_YEAR_END_FILTERS } from '@books/shared';
import type { PracticeYearEndFilter, PracticeYearEndResponse, PracticeYearEndRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { BookX, CalendarCheck, FileCheck2, FileClock, LockKeyhole, LockKeyholeOpen, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { yearEndPath } from '../../entities/financial-year/index.js';
import { fyLabelOf, previousFyStart, usePracticeYearEnd } from '../../entities/practice-year-end/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatRelative } from '../../shared/lib/relativeTime.js';
import {
  ApiErrorState,
  BREAKPOINTS,
  Button,
  DataTable,
  DropdownMenuItem,
  EmptyState,
  FormField,
  PageContainer,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  StatCard,
  StatusChip,
  cn,
  toast,
  useMediaQuery,
} from '../../shared/ui/index.js';
import type { StatCardTone } from '../../shared/ui/index.js';

const ALL = 'all';
const PAGE_SIZE = 50;
/** The year in progress and the five before it. */
const YEARS_OFFERED = 6;

const TILE_LOOK: Record<'clients' | PracticeYearEndFilter, { icon: LucideIcon; tone: StatCardTone }> = {
  clients: { icon: Users, tone: 'primary' },
  closed: { icon: LockKeyhole, tone: 'success' },
  open: { icon: LockKeyholeOpen, tone: 'warning' },
  exported: { icon: FileCheck2, tone: 'success' },
  provisional_only: { icon: FileClock, tone: 'info' },
  no_books: { icon: BookX, tone: 'warning' },
} as Record<'clients' | PracticeYearEndFilter, { icon: LucideIcon; tone: StatCardTone }>;
const TILES: readonly { key: 'clients' | PracticeYearEndFilter; filter: PracticeYearEndFilter | null; count: keyof PracticeYearEndResponse['summary'] }[] = [
  { key: 'clients', filter: null, count: 'clients' },
  { key: 'closed', filter: 'closed', count: 'closed' },
  { key: 'open', filter: 'open', count: 'open' },
  { key: 'exported', filter: 'exported', count: 'packExported' },
  { key: 'provisional_only', filter: 'provisional_only', count: 'packProvisionalOnly' },
  { key: 'no_books', filter: 'no_books', count: 'noBooks' },
];

function BooksCell({ row }: { row: PracticeYearEndRow }) {
  const { t } = useAppTranslation('practice');
  if (row.status === 'closed') {
    return (
      <div className="flex flex-col items-start gap-0.5">
        <StatusChip tone="success">{t('yearEnd.books.closed')}</StatusChip>
        {row.closedAt ? <span className="text-xs text-text-muted">{t('yearEnd.by', { date: formatDate(row.closedAt), name: row.closedByName ?? '' })}</span> : null}
      </div>
    );
  }
  if (row.status === 'no_books') return <span className="text-sm text-text-muted">{t('yearEnd.books.none')}</span>;
  return <StatusChip tone={row.yearEnded ? 'warning' : 'neutral'}>{t(row.yearEnded ? 'yearEnd.books.ended' : 'yearEnd.books.inProgress')}</StatusChip>;
}

function PapersCell({ row }: { row: PracticeYearEndRow }) {
  const { t } = useAppTranslation('practice');
  const pack = row.lastPack;
  if (!pack) return <StatusChip tone="neutral">{t('yearEnd.papers.none')}</StatusChip>;
  return (
    <div className="flex flex-col items-start gap-0.5">
      <StatusChip tone={pack.provisional ? 'warning' : 'success'}>{t(pack.provisional ? 'yearEnd.papers.provisional' : 'yearEnd.papers.final')}</StatusChip>
      <span className="text-xs text-text-muted">{t('yearEnd.by', { date: formatDate(pack.exportedAt), name: pack.byName })}</span>
    </div>
  );
}

/** Desktop: a button. Below `md` the table puts row actions in its own menu, so the bare item is returned. */
function OpenAction({ busy, opening, onOpen }: { busy: boolean; opening: boolean; onOpen: () => void }) {
  const { t } = useAppTranslation('practice');
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  if (!isDesktop) {
    return (
      <DropdownMenuItem disabled={busy} onSelect={onOpen}>
        {t('yearEnd.open')}
      </DropdownMenuItem>
    );
  }
  return (
    <Button size="sm" variant="outline" disabled={busy} loading={opening} onClick={onOpen}>
      {t('yearEnd.open')}
    </Button>
  );
}

/**
 * The firm's year-end board (T-2013): per client, are one year's books closed and are the ITR papers exported. Year,
 * filter, search and page live in the URL. It shows status only, never a client's figures.
 */
export function PracticeYearEndBoard({ firmId }: { firmId: string }) {
  const { t, i18n } = useAppTranslation(['practice', 'common']);
  const { switchToCompany, status: contextStatus } = useActingContext();
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: ['status', 'fy'], defaultPageSize: PAGE_SIZE });
  const defaultFy = previousFyStart(todayIso());
  const askedFy = Number.parseInt(params.filters.fy ?? '', 10);
  const fy = Number.isNaN(askedFy) ? defaultFy : askedFy;
  const status = PRACTICE_YEAR_END_FILTERS.find((f) => f === params.filters.status) ?? null;
  const query = usePracticeYearEnd(firmId, {
    fy,
    page: params.page,
    pageSize: params.pageSize,
    ...(status ? { status } : {}),
    ...(params.search ? { search: params.search } : {}),
  });
  const [opening, setOpening] = useState<string | null>(null);

  async function open(row: PracticeYearEndRow) {
    if (opening !== null) return;
    setOpening(row.company.id);
    try {
      await switchToCompany(row.company.id, row.financialYearId ? yearEndPath(row.financialYearId) : undefined);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setOpening(null);
    }
  }

  const years = useMemo(() => {
    const offered = Array.from({ length: YEARS_OFFERED }, (_, i) => defaultFy + 1 - i);
    return offered.includes(fy) ? offered : [fy, ...offered];
  }, [defaultFy, fy]);

  const columns = useMemo<ColumnDef<PracticeYearEndRow, unknown>[]>(
    () => [
      {
        id: 'client',
        header: t('practice:yearEnd.col.client'),
        meta: { mobile: 'title' },
        cell: ({ row }) => {
          const { company } = row.original;
          return (
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium text-text">{company.name}</span>
              <span className="truncate text-xs text-text-muted">
                {[company.entityType ? t(`practice:yearEnd.entity.${company.entityType}`) : null, company.pan ?? t('practice:yearEnd.noPan')].filter(Boolean).join(' · ')}
              </span>
            </div>
          );
        },
      },
      { id: 'year', header: t('practice:yearEnd.col.year'), meta: { mobile: 'detail' }, cell: ({ row }) => <span className="tabular-nums">{row.original.fyLabel}</span> },
      { id: 'books', header: t('practice:yearEnd.col.books'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <BooksCell row={row.original} /> },
      { id: 'papers', header: t('practice:yearEnd.col.papers'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <PapersCell row={row.original} /> },
      {
        id: 'activity',
        header: t('practice:yearEnd.col.activity'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => (row.original.lastActivityAt ? formatRelative(row.original.lastActivityAt, i18n.language) : <span className="text-text-subtle">—</span>),
      },
    ],
    [t, i18n.language],
  );

  const data = query.data;
  const rows = data?.data ?? [];
  const filtered = params.search !== '' || status !== null;

  return (
    <PageContainer width="wide">
      <PageHeader icon={CalendarCheck} title={t('practice:yearEnd.title')} description={t('practice:yearEnd.description')} />

      <ul aria-label={t('practice:yearEnd.summary')} className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {TILES.map((tile) => (
          <li key={tile.key} aria-current={status === tile.filter ? 'true' : undefined}>
            <StatCard
              {...TILE_LOOK[tile.key]}
              label={t(`practice:yearEnd.tile.${tile.key as 'clients' | 'closed' | 'open' | 'exported' | 'provisional_only' | 'no_books'}`)}
              value={data ? data.summary[tile.count] : '—'}
              loading={query.isPending}
              onClick={() => params.setFilter('status', tile.filter)}
              className={cn('h-full', status === tile.filter && 'ring-2 ring-primary')}
            />
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <FormField label={t('practice:yearEnd.year')} className="w-full sm:w-40">
          <Select
            options={years.map((y) => ({ value: String(y), label: t('practice:yearEnd.yearOption', { label: fyLabelOf(y) }) }))}
            value={String(fy)}
            onValueChange={(v) => params.setFilter('fy', v === String(defaultFy) ? null : v)}
          />
        </FormField>
        <FormField label={t('practice:yearEnd.filterLabel')} className="w-full sm:w-56">
          <Select
            options={[ALL, ...PRACTICE_YEAR_END_FILTERS].map((f) => ({ value: f, label: t(`practice:yearEnd.filter.${f as 'all' | PracticeYearEndFilter}`) }))}
            value={status ?? ALL}
            onValueChange={(v) => params.setFilter('status', v === ALL ? null : v)}
          />
        </FormField>
        <SearchInput
          value={params.searchInput}
          onChange={params.setSearchInput}
          placeholder={t('practice:yearEnd.search')}
          aria-label={t('practice:yearEnd.search')}
          className="w-full sm:w-72"
        />
      </div>

      {query.isError && !data ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('practice:yearEnd.loadError')} />
      ) : (
        <>
          <div
            className={cn(
              'overflow-hidden rounded-lg border border-border bg-surface shadow-card transition-opacity duration-fast ease-standard',
              query.isPlaceholderData && 'opacity-60',
            )}
            aria-busy={query.isPlaceholderData}
          >
            <DataTable
              tableId="practice.yearEnd"
              density="compact"
              columns={columns}
              data={rows}
              loading={query.isPending}
              sort={null}
              onSortChange={() => undefined}
              getRowId={(row) => row.company.id}
              onRowClick={(row) => void open(row)}
              rowActions={(row) => (
                <OpenAction busy={opening !== null || contextStatus === 'syncing'} opening={opening === row.company.id} onOpen={() => void open(row)} />
              )}
              emptyState={
                filtered ? (
                  <EmptyState
                    title={t('practice:yearEnd.empty.filtered')}
                    description={t('practice:yearEnd.empty.filteredBody')}
                    action={
                      <Button variant="secondary" onClick={params.clearFilters}>
                        {t('common:actions.clearFilters')}
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={CalendarCheck}
                    title={t('practice:yearEnd.empty.title')}
                    description={t('practice:yearEnd.empty.body')}
                    action={
                      <Button asChild variant="secondary">
                        <Link to="/practice/clients">{t('practice:yearEnd.empty.action')}</Link>
                      </Button>
                    }
                  />
                )
              }
            />
          </div>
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
    </PageContainer>
  );
}
