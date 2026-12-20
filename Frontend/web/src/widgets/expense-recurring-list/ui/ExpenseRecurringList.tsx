import type { ExpenseRecurringView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { ExpensePartyCombobox, expenseScheduleSummary, ExpenseRecurringStatusChip, NEW_RECURRING_EXPENSE_PATH, PaymentModeChip, parseExpenseId, recurringExpensePath, useExpenseRecurringList } from '../../../entities/expense/index.js';
import type { ExpensePartyOption } from '../../../entities/expense/index.js';
import { useListQueryParams } from '../../../shared/hooks/useListQueryParams.js';
import { enumLabel, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Button, Can, DataTable, EmptyState, FadeIn, FilterBar, Pagination, ReportErrorState, Select } from '../../../shared/ui/index.js';
import type { FilterChip } from '../../../shared/ui/index.js';

const ALL = 'all';
const STATUSES = ['active', 'paused', 'ended'] as const;
const SORT_KEYS = ['name', 'nextRunDate'] as const;
const FILTER_KEYS = ['status', 'partyId'] as const;

/**
 * The recurring expense profiles (T-1513 D2): name, vendor, categories (first, "+n"), paid now or on credit, the amount of
 * each expense (the template total), the schedule in plain words, next run, the status with the pause reason and who set
 * it up. Filters (status, supplier, search), sort and paging live in the URL.
 */
export function ExpenseRecurringList() {
  const { t } = useExpensesTranslation();
  const navigate = useNavigate();
  const params = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: FILTER_KEYS });
  const status = (STATUSES as readonly string[]).includes(params.filters['status'] ?? '') ? (params.filters['status'] as (typeof STATUSES)[number]) : undefined;
  const partyId = parseExpenseId(params.filters['partyId']);
  const [picked, setPicked] = useState<ExpensePartyOption | null>(null);
  const partyValue: ExpensePartyOption | null = partyId ? (picked?.id === partyId ? picked : { id: partyId, name: t('expenses:list.filter.partyActive'), gstin: null, stateCode: '', creditDays: null }) : null;

  const query = useExpenseRecurringList({
    page: params.page,
    pageSize: params.pageSize,
    ...(status ? { status } : {}),
    ...(partyId ? { partyId } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort ? { sort: params.sort.key as (typeof SORT_KEYS)[number], order: params.sort.dir } : {}),
  });

  const columns = useMemo<ColumnDef<ExpenseRecurringView, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('expenses:recurring.list.col.name'),
        accessorFn: (row) => row.name,
        cell: ({ row }) => <span className="font-medium text-text">{row.original.name}</span>,
        meta: { kind: 'text', label: t('expenses:recurring.list.col.name'), sortKey: 'name', mobile: 'title' },
      },
      {
        id: 'vendor',
        header: t('expenses:recurring.list.col.vendor'),
        accessorFn: (row) => row.party?.name ?? row.vendorName ?? '',
        cell: ({ row }) => row.original.party?.name ?? row.original.vendorName ?? <span className="text-text-muted">—</span>,
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:recurring.list.col.vendor'), mobile: 'subtitle' },
      },
      {
        id: 'categories',
        header: t('expenses:recurring.list.col.categories'),
        accessorFn: (row) => row.categories.join(', '),
        cell: ({ row }) => {
          const [first, ...rest] = row.original.categories;
          return first ? (
            <span>
              {first}
              {rest.length > 0 ? <span className="ml-1 text-text-muted">{t('expenses:list.moreCategories', { count: rest.length })}</span> : null}
            </span>
          ) : (
            '—'
          );
        },
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:recurring.list.col.categories'), mobile: 'detail' },
      },
      {
        id: 'payment',
        header: t('expenses:recurring.list.col.payment'),
        accessorFn: (row) => row.paymentMode,
        cell: ({ row }) => <PaymentModeChip value={row.original.paymentMode} />,
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:recurring.list.col.payment'), mobile: 'detail' },
      },
      {
        id: 'amount',
        header: t('expenses:recurring.list.col.amount'),
        accessorFn: (row) => row.templateTotals.grandTotal,
        cell: ({ row }) => <span className="font-medium tabular-nums">{formatMoney(row.original.templateTotals.grandTotal)}</span>,
        enableSorting: false,
        meta: { kind: 'money', label: t('expenses:recurring.list.col.amount'), align: 'right', mobile: 'detail' },
      },
      {
        id: 'schedule',
        header: t('expenses:recurring.list.col.schedule'),
        accessorFn: (row) => expenseScheduleSummary(t, row.schedule),
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:recurring.list.col.schedule'), mobile: 'detail' },
      },
      {
        id: 'nextRunDate',
        header: t('expenses:recurring.list.col.nextRun'),
        accessorFn: (row) => row.nextRunDate ?? '',
        cell: ({ row }) => (row.original.nextRunDate ? <span className="tabular-nums">{formatDate(row.original.nextRunDate)}</span> : '—'),
        meta: { kind: 'date', label: t('expenses:recurring.list.col.nextRun'), sortKey: 'nextRunDate', mobile: 'detail' },
      },
      {
        id: 'status',
        header: t('expenses:recurring.list.col.status'),
        accessorFn: (row) => row.status,
        cell: ({ row }) => <ExpenseRecurringStatusChip status={row.original.status} pausedReason={row.original.pausedReason} />,
        enableSorting: false,
        meta: { kind: 'status', label: t('expenses:recurring.list.col.status'), mobile: 'detail' },
      },
      {
        id: 'owner',
        header: t('expenses:recurring.list.col.owner'),
        accessorFn: (row) => row.owner.name,
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:recurring.list.col.owner'), mobile: 'hidden' },
      },
    ],
    [t],
  );

  const statusOptions = [{ value: ALL, label: t('expenses:recurring.list.filter.allStatuses') }, ...STATUSES.map((v) => ({ value: v, label: enumLabel(t, 'recurringStatus', v) }))];
  const hasFilters = Boolean(status || partyId || params.search);
  const rows = query.data?.data ?? [];

  const chips: FilterChip[] = [];
  if (status) chips.push({ key: 'status', label: `${t('expenses:list.filter.status')}: ${enumLabel(t, 'recurringStatus', status)}`, onRemove: () => params.setFilter('status', null) });
  if (partyId) chips.push({ key: 'party', label: `${t('expenses:list.filter.party')}: ${partyValue?.name ?? ''}`, onRemove: () => { setPicked(null); params.setFilter('partyId', null); } });

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('expenses:recurring.list.searchPlaceholder') }}
        chips={chips}
        onClearAll={params.clearFilters}
        resultCount={query.data ? t('expenses:recurring.list.resultCount', { count: query.data.total }) : undefined}
      >
        <Select
          aria-label={t('expenses:list.filter.status')}
          options={statusOptions}
          value={status ?? ALL}
          onValueChange={(v) => params.setFilter('status', v === ALL ? null : v)}
          className="w-full md:w-40"
        />
        <ExpensePartyCombobox
          value={{ party: partyValue, typedName: '' }}
          onChange={(v) => {
            setPicked(v.party);
            params.setFilter('partyId', v.party?.id ?? null);
          }}
          placeholder={t('expenses:list.filter.party')}
          aria-label={t('expenses:list.filter.party')}
          clearable
          className="w-full md:w-56"
        />
      </FilterBar>
      {query.error ? (
        <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('expenses:recurring.list.what')} />
      ) : (
        <FadeIn className="flex flex-col gap-3">
          <DataTable
            columns={columns}
            data={rows}
            loading={query.isLoading}
            sort={params.sort}
            onSortChange={params.setSort}
            getRowId={(row) => row.id}
            tableId="expenses.recurring"
            columnChooser
            onRowClick={(row) => void navigate(recurringExpensePath(row.id))}
            emptyState={
              <EmptyState
                variant={hasFilters ? 'search' : 'page'}
                title={hasFilters ? t('expenses:recurring.list.noMatch') : t('expenses:recurring.list.emptyTitle')}
                description={hasFilters ? t('expenses:recurring.list.noMatchBody') : t('expenses:recurring.list.emptyBody')}
                action={
                  hasFilters ? (
                    <Button type="button" variant="secondary" onClick={params.clearFilters}>
                      {t('common:actions.clearFilters')}
                    </Button>
                  ) : (
                    <Can permission="expenses.create">
                      <Button asChild>
                        <Link to={NEW_RECURRING_EXPENSE_PATH}>{t('expenses:recurring.list.new')}</Link>
                      </Button>
                    </Can>
                  )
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
