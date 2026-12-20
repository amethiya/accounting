import type { RecurringProfileView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { scheduleSummary } from '../../entities/recurring-schedule/index.js';
import {
  INVOICES_PATH,
  RecurringStatusChip,
  SalesCustomerCombobox,
  parseSalesId,
  recurringPath,
  useRecurringList,
  useSalesDefaults,
} from '../../entities/sales-document/index.js';
import type { SalesCustomerOption } from '../../entities/sales-document/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { enumLabel, useSalesTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Button, DataTable, EmptyState, FadeIn, FilterBar, Pagination, ReportErrorState, Select, PageSkeleton } from '../../shared/ui/index.js';
import type { FilterChip } from '../../shared/ui/index.js';

const ALL = 'all';
const STATUSES = ['active', 'paused', 'ended'] as const;
const SORT_KEYS = ['name', 'nextRunDate'] as const;
const FILTER_KEYS = ['status', 'customerId'] as const;

/**
 * `/sales/recurring` (T-1313 D4): profiles with Name, Customer, a plain schedule ("Every month on day 5"), Next run, how
 * many invoices were generated and the status with the pause reason. The list is hidden (and redirected) while the
 * `recurringInvoices` feature is off; fail closed until the company's defaults answer.
 */
export function SalesRecurringListPage() {
  const defaults = useSalesDefaults();
  if (defaults.isLoading) return <PageSkeleton variant="list" />;
  if (!defaults.data?.features.recurringInvoices) return <Navigate to={INVOICES_PATH} replace />;
  return <RecurringList />;
}

function RecurringList() {
  const { t } = useSalesTranslation();
  const navigate = useNavigate();
  const params = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: FILTER_KEYS });
  const status = (STATUSES as readonly string[]).includes(params.filters['status'] ?? '') ? (params.filters['status'] as (typeof STATUSES)[number]) : undefined;
  const customerId = parseSalesId(params.filters['customerId']);
  const [picked, setPicked] = useState<SalesCustomerOption | null>(null);
  const customerValue: SalesCustomerOption | null = customerId
    ? picked?.id === customerId
      ? picked
      : { id: customerId, name: t('sales:list.filter.customerActive'), gstin: null, stateCode: '', creditDays: null }
    : null;

  const query = useRecurringList({
    page: params.page,
    pageSize: params.pageSize,
    ...(status ? { status } : {}),
    ...(customerId ? { customerId } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort ? { sort: params.sort.key as (typeof SORT_KEYS)[number], order: params.sort.dir } : {}),
  });

  const columns = useMemo<ColumnDef<RecurringProfileView, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('sales:recurring.list.col.name'),
        accessorFn: (row) => row.name,
        cell: ({ row }) => <span className="font-medium text-text">{row.original.name}</span>,
        meta: { sortKey: 'name', kind: 'text', label: t('sales:recurring.list.col.name'), mobile: 'title' },
      },
      { id: 'customer', header: t('sales:recurring.list.col.customer'), accessorFn: (row) => row.customer.name, meta: { kind: 'text', label: t('sales:recurring.list.col.customer'), mobile: 'subtitle' } },
      { id: 'schedule', header: t('sales:recurring.list.col.schedule'), accessorFn: (row) => scheduleSummary(t, row.schedule), meta: { kind: 'text', label: t('sales:recurring.list.col.schedule'), mobile: 'detail' } },
      {
        id: 'nextRunDate',
        header: t('sales:recurring.list.col.nextRun'),
        accessorFn: (row) => row.nextRunDate ?? '',
        cell: ({ row }) => (row.original.nextRunDate ? <span className="tabular-nums">{formatDate(row.original.nextRunDate)}</span> : '—'),
        meta: { sortKey: 'nextRunDate', kind: 'date', label: t('sales:recurring.list.col.nextRun'), mobile: 'detail' },
      },
      {
        id: 'generated',
        header: t('sales:recurring.list.col.generated'),
        accessorFn: (row) => row.generatedCount,
        cell: ({ row }) => <span className="tabular-nums">{row.original.generatedCount}</span>,
        meta: { kind: 'number', label: t('sales:recurring.list.col.generated'), mobile: 'detail' },
      },
      {
        id: 'status',
        header: t('sales:recurring.list.col.status'),
        accessorFn: (row) => row.status,
        cell: ({ row }) => <RecurringStatusChip status={row.original.status} pausedReason={row.original.pausedReason} />,
        meta: { kind: 'status', label: t('sales:recurring.list.col.status'), mobile: 'detail' },
      },
    ],
    [t],
  );

  const statusOptions = [{ value: ALL, label: t('sales:list.filter.allStatuses') }, ...STATUSES.map((v) => ({ value: v, label: enumLabel(t, 'recurringStatus', v) }))];
  const hasFilters = Boolean(status || customerId || params.search);
  const rows = query.data?.data ?? [];

  const chips: FilterChip[] = [];
  if (status) chips.push({ key: 'status', label: `${t('sales:list.filter.status')}: ${enumLabel(t, 'recurringStatus', status)}`, onRemove: () => params.setFilter('status', null) });
  if (customerId) chips.push({ key: 'customer', label: `${t('sales:list.filter.customer')}: ${customerValue?.name ?? ''}`, onRemove: () => { setPicked(null); params.setFilter('customerId', null); } });

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('sales:recurring.list.searchPlaceholder') }}
        chips={chips}
        onClearAll={params.clearFilters}
        resultCount={query.data ? t('sales:list.resultCount', { count: query.data.total }) : undefined}
      >
        <Select aria-label={t('sales:list.filter.status')} options={statusOptions} value={status ?? ALL} onValueChange={(v) => params.setFilter('status', v === ALL ? null : v)} className="w-full md:w-40" />
        <SalesCustomerCombobox
          value={customerValue}
          onChange={(c) => {
            setPicked(c);
            params.setFilter('customerId', c?.id ?? null);
          }}
          placeholder={t('sales:list.filter.customer')}
          aria-label={t('sales:list.filter.customer')}
          clearable
          className="w-full md:w-56"
        />
      </FilterBar>
      {query.error ? (
        <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('sales:recurring.list.what')} />
      ) : (
        <FadeIn className="flex flex-col gap-3">
          <DataTable
            columns={columns}
            data={rows}
            loading={query.isLoading}
            sort={params.sort}
            onSortChange={params.setSort}
            getRowId={(row) => row.id}
            tableId="sales.recurring"
            columnChooser
            onRowClick={(row) => void navigate(recurringPath(row.id))}
            emptyState={
              <EmptyState
                variant={hasFilters ? 'search' : 'page'}
                title={hasFilters ? t('sales:recurring.list.noMatch') : t('sales:recurring.list.emptyTitle')}
                description={hasFilters ? t('sales:list.empty.noMatchBody') : t('sales:recurring.list.emptyBody')}
                action={
                  hasFilters ? (
                    <Button type="button" variant="secondary" onClick={params.clearFilters}>
                      {t('common:actions.clearFilters')}
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {query.data ? (
            <Pagination page={query.data.page} pageSize={query.data.pageSize} total={query.data.total} totalPages={query.data.totalPages} onPageChange={params.setPage} onPageSizeChange={params.setPageSize} />
          ) : null}
        </FadeIn>
      )}
    </div>
  );
}
