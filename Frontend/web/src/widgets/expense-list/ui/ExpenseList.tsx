import type { ExpenseSummary } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Paperclip } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import {
  EXPENSE_FILTER_KEYS,
  EXPENSE_PAYMENT_FILTERS,
  EXPENSE_REVIEW_FILTERS,
  EXPENSE_SORT_KEYS,
  EXPENSE_STATUS_FILTERS,
  ExpenseNumber,
  ExpensePartyCombobox,
  ExpenseStatusChip,
  NEW_EXPENSE_PATH,
  PaymentModeChip,
  expensePath,
  parseExpenseDate,
  parseExpenseId,
  parseExpensePaymentMode,
  parseExpenseReviewState,
  parseExpenseStatus,
  useExpenseDefaults,
  useExpenseList,
} from '../../../entities/expense/index.js';
import type { ExpensePartyOption, ExpenseSortKey } from '../../../entities/expense/index.js';
import { newExpenseFromReceiptPath } from '../../../entities/expense-receipt/index.js';
import { ScanReceiptButton } from '../../../features/upload-expense-receipt/index.js';
import { useListQueryParams } from '../../../shared/hooks/useListQueryParams.js';
import { enumLabel, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { Button, Can, DataTable, EmptyState, FadeIn, FilterBar, Input, Pagination, ReportErrorState, Select, rowChangedClass, rowSettledClass } from '../../../shared/ui/index.js';
import type { FilterChip } from '../../../shared/ui/index.js';

const ALL = 'all';

/**
 * The expense list (T-1511 D3): number (or "Draft" / "Numbered on approval"), date, vendor, categories (first, "+n"),
 * paid from or "On credit", total and ITC (right-aligned), receipt count, status and who created it. Filters, sort and
 * paging all live in the URL; an expense saved a moment ago flashes once when the user comes back to the list.
 */
export function ExpenseList() {
  const { t } = useExpensesTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useListQueryParams({ allowedSortKeys: EXPENSE_SORT_KEYS, filterKeys: EXPENSE_FILTER_KEYS });
  const defaults = useExpenseDefaults().data;

  const status = parseExpenseStatus(params.filters['status']);
  const reviewState = parseExpenseReviewState(params.filters['reviewState']);
  const paymentMode = parseExpensePaymentMode(params.filters['paymentMode']);
  const categoryId = parseExpenseId(params.filters['categoryId']);
  const partyId = parseExpenseId(params.filters['partyId']);
  const paidFromLedgerId = parseExpenseId(params.filters['paidFromLedgerId']);
  const dateFrom = parseExpenseDate(params.filters['dateFrom']);
  const dateTo = parseExpenseDate(params.filters['dateTo']);
  const hasReceipt = params.filters['hasReceipt'] === 'true';
  const [picked, setPicked] = useState<ExpensePartyOption | null>(null);
  const partyValue: ExpensePartyOption | null = partyId ? (picked?.id === partyId ? picked : { id: partyId, name: t('expenses:list.filter.partyActive'), gstin: null, stateCode: '', creditDays: null }) : null;

  const query = useExpenseList({
    page: params.page,
    pageSize: params.pageSize,
    ...(status ? { status } : {}),
    ...(reviewState ? { reviewState } : {}),
    ...(paymentMode ? { paymentMode } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(partyId ? { partyId } : {}),
    ...(paidFromLedgerId ? { paidFromLedgerId } : {}),
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
    ...(hasReceipt ? { hasReceipt: true } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort ? { sort: params.sort.key as ExpenseSortKey, order: params.sort.dir } : {}),
  });

  const changedId = (location.state as { changedId?: string } | null)?.changedId ?? null;
  const [flash, setFlash] = useState<'changed' | 'settled' | null>(changedId ? 'changed' : null);
  useEffect(() => {
    if (!changedId) return;
    setFlash('changed');
    const frame = requestAnimationFrame(() => setFlash('settled'));
    return () => cancelAnimationFrame(frame);
  }, [changedId]);

  const columns = useMemo<ColumnDef<ExpenseSummary, unknown>[]>(
    () => [
      {
        id: 'number',
        header: t('expenses:list.col.number'),
        accessorFn: (row) => row.number ?? '',
        cell: ({ row }) => <ExpenseNumber number={row.original.number} underReview={row.original.review?.state === 'submitted' || row.original.review?.state === 'returned'} />,
        meta: { kind: 'text', label: t('expenses:list.col.number'), sortKey: 'number', mobile: 'title' },
      },
      {
        id: 'date',
        header: t('expenses:list.col.date'),
        accessorFn: (row) => row.date,
        cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.date)}</span>,
        meta: { kind: 'date', label: t('expenses:list.col.date'), sortKey: 'date', mobile: 'subtitle' },
      },
      {
        id: 'vendor',
        header: t('expenses:list.col.vendor'),
        accessorFn: (row) => row.vendorName ?? '',
        cell: ({ row }) => row.original.vendorName ?? <span className="text-text-muted">—</span>,
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:list.col.vendor'), mobile: 'detail' },
      },
      {
        id: 'categories',
        header: t('expenses:list.col.categories'),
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
        meta: { kind: 'text', label: t('expenses:list.col.categories'), mobile: 'detail' },
      },
      {
        id: 'payment',
        header: t('expenses:list.col.payment'),
        accessorFn: (row) => row.paymentMode,
        cell: ({ row }) =>
          row.original.paymentMode === 'payable' ? (
            <PaymentModeChip value="payable" />
          ) : (
            <span className="inline-flex flex-wrap items-center gap-1">
              <PaymentModeChip value="paid" />
              {row.original.paidFrom ? <span className="text-xs text-text-muted">{row.original.paidFrom.name}</span> : null}
            </span>
          ),
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:list.col.payment'), mobile: 'detail' },
      },
      {
        id: 'grandTotal',
        header: t('expenses:list.col.total'),
        accessorFn: (row) => row.grandTotal,
        cell: ({ row }) => <span className="font-medium tabular-nums">{formatMoney(row.original.grandTotal)}</span>,
        meta: { kind: 'money', label: t('expenses:list.col.total'), sortKey: 'grandTotal', align: 'right', mobile: 'detail' },
      },
      {
        id: 'itc',
        header: t('expenses:list.col.itc'),
        accessorFn: (row) => row.itcTotal,
        cell: ({ row }) => <span className="tabular-nums text-text-muted">{formatMoney(row.original.itcTotal)}</span>,
        enableSorting: false,
        meta: { kind: 'money', label: t('expenses:list.col.itc'), align: 'right', mobile: 'hidden' },
      },
      {
        id: 'receipts',
        header: t('expenses:list.col.receipts'),
        accessorFn: (row) => row.receiptCount,
        cell: ({ row }) =>
          row.original.receiptCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-text-muted" aria-label={t('expenses:list.receiptCount', { count: row.original.receiptCount })}>
              <Paperclip aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="tabular-nums">{row.original.receiptCount}</span>
            </span>
          ) : (
            ''
          ),
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:list.col.receipts'), mobile: 'hidden' },
      },
      {
        id: 'status',
        header: t('expenses:list.col.status'),
        accessorFn: (row) => row.status,
        cell: ({ row }) => <ExpenseStatusChip status={row.original.status} review={row.original.review} />,
        enableSorting: false,
        meta: { kind: 'status', label: t('expenses:list.col.status'), mobile: 'detail' },
      },
      {
        id: 'createdBy',
        header: t('expenses:list.col.createdBy'),
        accessorFn: (row) => row.createdBy.name,
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:list.col.createdBy'), mobile: 'hidden' },
      },
    ],
    [t],
  );

  const statusOptions = [{ value: ALL, label: t('expenses:list.filter.allStatuses') }, ...EXPENSE_STATUS_FILTERS.map((v) => ({ value: v, label: enumLabel(t, 'expenseStatus', v) }))];
  const reviewOptions = [{ value: ALL, label: t('expenses:list.filter.allReview') }, ...EXPENSE_REVIEW_FILTERS.map((v) => ({ value: v, label: enumLabel(t, 'reviewState', v) }))];
  const paymentOptions = [{ value: ALL, label: t('expenses:list.filter.allPayments') }, ...EXPENSE_PAYMENT_FILTERS.map((v) => ({ value: v, label: enumLabel(t, 'expensePaymentMode', v) }))];
  const categoryOptions = [{ value: ALL, label: t('expenses:list.filter.allCategories') }, ...(defaults?.categories ?? []).map((c) => ({ value: c.id, label: c.name }))];
  const paidFromOptions = [{ value: ALL, label: t('expenses:list.filter.allPaidFrom') }, ...(defaults?.paidFromLedgers ?? []).map((l) => ({ value: l.id, label: l.name }))];
  const hasFilters = Boolean(status || reviewState || paymentMode || categoryId || partyId || paidFromLedgerId || dateFrom || dateTo || hasReceipt || params.search);
  const rows = query.data?.data ?? [];

  const chips: FilterChip[] = [];
  if (status) chips.push({ key: 'status', label: `${t('expenses:list.filter.status')}: ${enumLabel(t, 'expenseStatus', status)}`, onRemove: () => params.setFilter('status', null) });
  if (reviewState) chips.push({ key: 'review', label: `${t('expenses:list.filter.review')}: ${enumLabel(t, 'reviewState', reviewState)}`, onRemove: () => params.setFilter('reviewState', null) });
  if (paymentMode) chips.push({ key: 'payment', label: `${t('expenses:list.filter.payment')}: ${enumLabel(t, 'expensePaymentMode', paymentMode)}`, onRemove: () => params.setFilter('paymentMode', null) });
  if (categoryId) chips.push({ key: 'category', label: `${t('expenses:list.filter.category')}: ${defaults?.categories.find((c) => c.id === categoryId)?.name ?? ''}`, onRemove: () => params.setFilter('categoryId', null) });
  if (paidFromLedgerId) chips.push({ key: 'paidFrom', label: `${t('expenses:list.filter.paidFrom')}: ${defaults?.paidFromLedgers.find((l) => l.id === paidFromLedgerId)?.name ?? ''}`, onRemove: () => params.setFilter('paidFromLedgerId', null) });
  if (partyId) chips.push({ key: 'party', label: `${t('expenses:list.filter.party')}: ${partyValue?.name ?? ''}`, onRemove: () => { setPicked(null); params.setFilter('partyId', null); } });
  if (dateFrom) chips.push({ key: 'from', label: `${t('expenses:list.filter.from')}: ${formatDate(dateFrom)}`, onRemove: () => params.setFilter('dateFrom', null) });
  if (dateTo) chips.push({ key: 'to', label: `${t('expenses:list.filter.to')}: ${formatDate(dateTo)}`, onRemove: () => params.setFilter('dateTo', null) });
  if (hasReceipt) chips.push({ key: 'hasReceipt', label: t('expenses:list.filter.hasReceipt'), onRemove: () => params.setFilter('hasReceipt', null) });

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('expenses:list.searchPlaceholder') }}
        chips={chips}
        onClearAll={params.clearFilters}
        resultCount={query.data ? t('expenses:list.resultCount', { count: query.data.total }) : undefined}
      >
        <Select aria-label={t('expenses:list.filter.status')} options={statusOptions} value={status ?? ALL} onValueChange={(v) => params.setFilter('status', v === ALL ? null : v)} className="w-full md:w-40" />
        <Select aria-label={t('expenses:list.filter.review')} options={reviewOptions} value={reviewState ?? ALL} onValueChange={(v) => params.setFilter('reviewState', v === ALL ? null : v)} className="w-full md:w-44" />
        <Select aria-label={t('expenses:list.filter.payment')} options={paymentOptions} value={paymentMode ?? ALL} onValueChange={(v) => params.setFilter('paymentMode', v === ALL ? null : v)} className="w-full md:w-40" />
        <Select aria-label={t('expenses:list.filter.category')} options={categoryOptions} value={categoryId ?? ALL} onValueChange={(v) => params.setFilter('categoryId', v === ALL ? null : v)} className="w-full md:w-48" />
        <Select aria-label={t('expenses:list.filter.paidFrom')} options={paidFromOptions} value={paidFromLedgerId ?? ALL} onValueChange={(v) => params.setFilter('paidFromLedgerId', v === ALL ? null : v)} className="w-full md:w-44" />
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
        <div className="flex items-center gap-2">
          <Input type="date" aria-label={t('expenses:list.filter.from')} value={dateFrom ?? ''} onChange={(e) => params.setFilter('dateFrom', e.target.value || null)} className="w-full md:w-40" />
          <span aria-hidden="true" className="text-text-muted">
            –
          </span>
          <Input type="date" aria-label={t('expenses:list.filter.to')} value={dateTo ?? ''} onChange={(e) => params.setFilter('dateTo', e.target.value || null)} className="w-full md:w-40" />
        </div>
        <Button type="button" variant={hasReceipt ? 'secondary' : 'outline'} aria-pressed={hasReceipt} onClick={() => params.setFilter('hasReceipt', hasReceipt ? null : 'true')}>
          {t('expenses:list.filter.hasReceipt')}
        </Button>
      </FilterBar>

      {query.error ? (
        <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('expenses:list.what')} />
      ) : (
        <FadeIn className="flex flex-col gap-3">
          <DataTable
            columns={columns}
            data={rows}
            loading={query.isLoading}
            sort={params.sort}
            onSortChange={params.setSort}
            getRowId={(row) => row.id}
            tableId="expenses.list"
            columnChooser
            {...(rows.length ? { totals: { label: t('expenses:list.pageTotal'), cells: { grandTotal: formatMoney(sumMoney(rows.map((r) => r.grandTotal))), itc: formatMoney(sumMoney(rows.map((r) => r.itcTotal))) } } } : {})}
            onRowClick={(row) => void navigate(expensePath(row.id))}
            rowClassName={(row) => (row.id === changedId && flash ? (flash === 'changed' ? rowChangedClass : rowSettledClass) : undefined)}
            emptyState={
              <EmptyState
                variant={hasFilters ? 'search' : 'page'}
                title={hasFilters ? t('expenses:list.empty.noMatch') : t('expenses:list.empty.title')}
                description={hasFilters ? t('expenses:list.empty.noMatchBody') : t('expenses:list.empty.body')}
                action={
                  hasFilters ? (
                    <Button type="button" variant="secondary" onClick={params.clearFilters}>
                      {t('common:actions.clearFilters')}
                    </Button>
                  ) : (
                    <div className="flex flex-wrap items-start justify-center gap-2">
                      <ScanReceiptButton variant="primary" onUploaded={(receipt) => void navigate(newExpenseFromReceiptPath(receipt.id))} />
                      <Can permission="expenses.create">
                        <Button asChild variant="secondary">
                          <Link to={NEW_EXPENSE_PATH}>{t('expenses:layout.record')}</Link>
                        </Button>
                      </Can>
                    </div>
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
