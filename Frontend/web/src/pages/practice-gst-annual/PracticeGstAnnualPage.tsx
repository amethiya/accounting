import { GST_FIRST_FY, PRACTICE_GST_ANNUAL_FILTERS } from '@books/shared';
import type { PracticeGstAnnualFilter, PracticeGstAnnualResponse, PracticeGstAnnualRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { BadgeIndianRupee, Briefcase, CheckCheck, CircleHelp, CircleSlash, Clock, Hourglass, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { usePracticeGstAnnual } from '../../entities/gst/index.js';
import { fyLabelOf, previousFyStart } from '../../entities/practice-year-end/index.js';
import { useFirmId } from '../../entities/review-queue/index.js';
import { AnnualReturnDrawer } from '../../features/record-annual-return/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useGstTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import {
  ApiErrorState,
  BREAKPOINTS,
  Button,
  DataTable,
  DropdownMenuItem,
  EmptyState,
  FilterBar,
  PageContainer,
  PageHeader,
  Pagination,
  Select,
  StatCard,
  StatusChip,
  cn,
  useMediaQuery,
} from '../../shared/ui/index.js';
import type { StatCardTone } from '../../shared/ui/index.js';

type Summary = PracticeGstAnnualResponse['summary'];

/** Each tile filters the list to exactly the clients it counts. */
const TILES: { key: keyof Summary; filter: PracticeGstAnnualFilter | null; icon: LucideIcon; tone: StatCardTone }[] = [
  { key: 'overdue', filter: 'overdue', icon: Clock, tone: 'danger' },
  { key: 'toFile', filter: 'to_file', icon: Hourglass, tone: 'warning' },
  { key: 'check', filter: 'check', icon: CircleHelp, tone: 'info' },
  { key: 'filed', filter: 'filed', icon: CheckCheck, tone: 'success' },
  { key: 'notNeeded', filter: 'not_needed', icon: CircleSlash, tone: 'info' },
  { key: 'clients', filter: null, icon: Users, tone: 'primary' },
];
const NEED_TONE = { needed: 'warning', not_needed: 'neutral', check: 'info' } as const;
const STATUS_TONE = { not_started: 'neutral', in_progress: 'info', filed: 'success' } as const;
/** The year in progress and the five before it. */
const YEARS_OFFERED = 6;

function NeedCell({ row }: { row: PracticeGstAnnualRow }) {
  const { t } = useGstTranslation();
  return (
    <div className="flex flex-col items-start gap-0.5">
      <StatusChip tone={NEED_TONE[row.need]}>{t(`gst:annual.need.${row.need}`)}</StatusChip>
      <span className="text-xs text-text-muted">{t(`gst:annual.reason.${row.reason}`)}</span>
    </div>
  );
}

function StatusCell({ row }: { row: PracticeGstAnnualRow }) {
  const { t } = useGstTranslation();
  const { record } = row;
  if (row.need === 'not_needed' && record.status === 'not_started') return <span className="text-text-subtle">—</span>;
  return (
    <div className="flex flex-col items-start gap-0.5">
      {row.overdue ? <StatusChip tone="danger">{t('gst:annual.overdue')}</StatusChip> : <StatusChip tone={STATUS_TONE[record.status]}>{t(`gst:annual.status.${record.status}`)}</StatusChip>}
      {record.filedOn ? <span className="text-xs text-text-muted">{t('gst:annual.filedOn', { date: formatDate(record.filedOn) })}</span> : null}
      {row.overdue && record.status === 'in_progress' ? <span className="text-xs text-text-muted">{t('gst:annual.status.in_progress')}</span> : null}
    </div>
  );
}

/**
 * `/practice/gst-annual?fy=` (T-5803): which clients need the yearly GST return, by when, and whether it is done. Year,
 * filter, search and page live in the URL. Nothing is filed from here.
 */
export function PracticeGstAnnualPage() {
  const { t } = useGstTranslation();
  const firmId = useFirmId();
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: ['status', 'fy'], defaultPageSize: 50 });
  const [editing, setEditing] = useState<PracticeGstAnnualRow | null>(null);

  const lastYear = previousFyStart(todayIso());
  const asked = Number.parseInt(params.filters.fy ?? '', 10);
  const fy = asked >= GST_FIRST_FY && asked <= lastYear + 1 ? asked : lastYear;
  const offered = Array.from({ length: YEARS_OFFERED }, (_, i) => lastYear + 1 - i);
  const years = offered.includes(fy) ? offered : [...offered, fy];
  const status = PRACTICE_GST_ANNUAL_FILTERS.find((f) => f === params.filters.status) ?? null;
  const query = usePracticeGstAnnual(firmId, { fy, page: params.page, pageSize: Math.min(params.pageSize, 100), ...(status ? { status } : {}), ...(params.search ? { search: params.search } : {}) });

  const columns = useMemo<ColumnDef<PracticeGstAnnualRow, unknown>[]>(
    () => [
      {
        id: 'client',
        header: t('gst:practice.column.client'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <span className="flex min-w-0 max-w-[20rem] flex-col">
            <span className="truncate font-medium text-text" title={row.original.company.name}>
              {row.original.company.name}
            </span>
            <span className="truncate text-xs font-normal tabular-nums text-text-muted">{row.original.company.gstin ?? t('gst:practice.noGstin')}</span>
          </span>
        ),
      },
      { id: 'need', header: t('gst:annual.column.need'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <NeedCell row={row.original} /> },
      { id: 'status', header: t('gst:annual.column.status'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <StatusCell row={row.original} /> },
      {
        id: 'reconciliation',
        header: t('gst:annual.column.reconciliation'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => {
          const { record, reconciliation, need } = row.original;
          if (record.reconciliationFiled) return t('gst:annual.reconciliation.filed');
          return reconciliation && need !== 'not_needed' ? t('gst:annual.reconciliation.needed') : <span className="text-text-subtle">—</span>;
        },
      },
      {
        id: 'returns',
        header: t('gst:annual.column.returns'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => {
          const { filed, total } = row.original.returns;
          return total === 0 ? <span className="text-text-subtle">—</span> : <span className="tabular-nums">{t('gst:annual.returns', { filed, total })}</span>;
        },
      },
      {
        id: 'note',
        header: t('gst:annual.form.note'),
        meta: { mobile: 'detail' },
        cell: ({ row }) =>
          row.original.record.note ? (
            <span className="block max-w-[14rem] truncate" title={row.original.record.note}>
              {row.original.record.note}
            </span>
          ) : (
            <span className="text-text-subtle">—</span>
          ),
      },
    ],
    [t],
  );

  if (firmId === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <EmptyState icon={Briefcase} title={t('gst:practice.noFirm.title')} description={t('gst:practice.noFirm.body')} />
      </div>
    );
  }

  const data = query.data;
  const rows = data?.data ?? [];
  const can = data?.can ?? { edit: false, file: false };
  const mayUpdate = (row: PracticeGstAnnualRow) => can.edit && (row.record.status !== 'filed' || can.file);
  const setStatus = (next: PracticeGstAnnualFilter | null) => params.setFilter('status', next);
  const filtering = status !== null || params.search !== '';
  const year = fyLabelOf(fy);

  return (
    <PageContainer width="wide">
      <PageHeader title={t('gst:annual.title')} description={t('gst:annual.description')} icon={BadgeIndianRupee} />

      {query.isError && !data ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:annual.what')} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {TILES.map(({ key, filter, icon, tone }) => {
              const active = filter !== null && status === filter;
              return (
                <StatCard
                  key={key}
                  label={t(`gst:annual.tile.${key}`)}
                  icon={icon}
                  tone={tone}
                  value={data ? data.summary[key] : '—'}
                  loading={!data}
                  onClick={() => setStatus(active ? null : filter)}
                  className={active ? 'ring-2 ring-primary' : ''}
                />
              );
            })}
          </div>

          {data ? (
            <div className="flex flex-col gap-1 text-sm text-text-muted" aria-live="polite">
              <p>
                {data.due ? <span className="font-medium text-text">{t('gst:annual.due', { year, date: formatDate(data.due) })}</span> : null}{' '}
                {data.limits.annual && data.limits.reconciliation
                  ? t('gst:annual.limits', { annual: formatMoney(data.limits.annual), reconciliation: formatMoney(data.limits.reconciliation) })
                  : null}
              </p>
              <p>{t('gst:annual.panNote')}</p>
            </div>
          ) : null}

          <FilterBar
            search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('gst:practice.search') }}
            chips={status ? [{ key: 'status', label: t(`gst:annual.filter.${status}`), onRemove: () => setStatus(null) }] : []}
            onClearAll={params.clearFilters}
            resultCount={data ? t('gst:practice.results', { count: data.total }) : undefined}
          >
            <div className="w-full md:w-48">
              <Select
                aria-label={t('gst:annual.year')}
                value={String(fy)}
                options={years.map((y) => ({ value: String(y), label: t('gst:annual.yearOption', { year: fyLabelOf(y) }) }))}
                onValueChange={(next) => params.setFilter('fy', next === String(lastYear) ? null : next)}
              />
            </div>
          </FilterBar>

          <div className={cn('transition-opacity duration-fast ease-standard', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isPlaceholderData}>
            <DataTable
              tableId="practice.gstAnnual"
              columnChooser
              density="compact"
              columns={columns}
              data={rows}
              loading={query.isPending}
              sort={null}
              onSortChange={() => undefined}
              getRowId={(row) => row.company.id}
              {...(can.edit ? { onRowClick: (row: PracticeGstAnnualRow) => (mayUpdate(row) ? setEditing(row) : undefined) } : {})}
              rowActions={(row) => {
                if (!mayUpdate(row)) return null;
                return isDesktop ? (
                  <Button type="button" size="sm" variant="outline" aria-label={t('gst:annual.updateNamed', { name: row.company.name })} onClick={() => setEditing(row)}>
                    {t('gst:annual.update')}
                  </Button>
                ) : (
                  <DropdownMenuItem onSelect={() => setEditing(row)}>{t('gst:annual.update')}</DropdownMenuItem>
                );
              }}
              emptyState={
                filtering ? (
                  <EmptyState
                    variant="search"
                    title={t('gst:practice.empty.filtered')}
                    action={
                      <Button type="button" variant="outline" onClick={params.clearFilters}>
                        {t('common:actions.clearFilters')}
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={Users}
                    title={t('gst:practice.empty.title')}
                    description={t('gst:practice.empty.description')}
                    action={
                      <Button asChild>
                        <Link to="/practice/clients">{t('gst:practice.empty.action')}</Link>
                      </Button>
                    }
                  />
                )
              }
            />
          </div>
          {rows.length > 0 && data ? (
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} totalPages={data.totalPages} onPageChange={params.setPage} onPageSizeChange={params.setPageSize} />
          ) : null}
        </>
      )}
      {editing ? <AnnualReturnDrawer row={editing} fy={fy} yearLabel={year} can={can} onClose={() => setEditing(null)} /> : null}
    </PageContainer>
  );
}
