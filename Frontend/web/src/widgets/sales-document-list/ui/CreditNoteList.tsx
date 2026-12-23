import type { SalesDocumentSummary } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import {
  DocumentNumber,
  SALES_FILTER_KEYS,
  SALES_REVIEW_FILTERS,
  SALES_SORT_KEYS,
  SALES_STATUS_FILTERS,
  SalesCustomerCombobox,
  SalesStatusChip,
  creditNotePath,
  parseSalesDate,
  parseSalesId,
  parseSalesReviewState,
  parseSalesStatus,
  useCreditNoteList,
} from '../../../entities/sales-document/index.js';
import type { SalesCustomerOption, SalesSortKey } from '../../../entities/sales-document/index.js';
import { PrintSalesDocument } from '../../../features/print-sales-document/index.js';
import { useListQueryParams } from '../../../shared/hooks/useListQueryParams.js';
import { usePickedOptions } from '../../../shared/hooks/usePickedOptions.js';
import { enumLabel, useSalesTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { tablePages } from '../../../shared/lib/tablePages.js';
import { Button, DataTable, EmptyState, ReportErrorState, rowChangedClass, rowSettledClass } from '../../../shared/ui/index.js';
import type { FilterField } from '../../../shared/ui/index.js';

const KINDS = ['return', 'adjustment'] as const;
const FILTER_KEYS = [...SALES_FILTER_KEYS, 'kind'] as const;

/**
 * The credit note list (T-1313 D1): number (or "Draft"), date, customer, total, status and who made it. Filters (status,
 * review state, kind, customer, date range, search), sort and paging live in the URL. There is no "New" button: a credit
 * note starts from a posted invoice, so the empty state says so.
 */
export function CreditNoteList() {
  const { t } = useSalesTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useListQueryParams({ allowedSortKeys: SALES_SORT_KEYS, filterKeys: FILTER_KEYS });

  const status = parseSalesStatus(params.filters['status']);
  const reviewState = parseSalesReviewState(params.filters['reviewState']);
  const kind = (KINDS as readonly string[]).includes(params.filters['kind'] ?? '') ? (params.filters['kind'] as (typeof KINDS)[number]) : undefined;
  const customerId = parseSalesId(params.filters['customerId']);
  const dateFrom = parseSalesDate(params.filters['dateFrom']);
  const dateTo = parseSalesDate(params.filters['dateTo']);
  const customers = usePickedOptions<SalesCustomerOption>((id) => ({ id, name: t('sales:list.filter.customerActive'), gstin: null, stateCode: '', creditDays: null }));

  const query = useCreditNoteList({
    page: params.page,
    pageSize: params.pageSize,
    ...(status ? { status } : {}),
    ...(reviewState ? { reviewState } : {}),
    ...(kind ? { kind } : {}),
    ...(customerId ? { customerId } : {}),
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort ? { sort: params.sort.key as SalesSortKey, order: params.sort.dir } : {}),
  });

  const changedId = (location.state as { changedId?: string } | null)?.changedId ?? null;
  const [flash, setFlash] = useState<'changed' | 'settled' | null>(changedId ? 'changed' : null);
  useEffect(() => {
    if (!changedId) return;
    setFlash('changed');
    const frame = requestAnimationFrame(() => setFlash('settled'));
    return () => cancelAnimationFrame(frame);
  }, [changedId]);

  const columns = useMemo<ColumnDef<SalesDocumentSummary, unknown>[]>(
    () => [
      { id: 'number', header: t('sales:list.col.number'), accessorFn: (row) => row.number ?? '', cell: ({ row }) => <DocumentNumber number={row.original.number} />, meta: { sortKey: 'number', kind: 'text', label: t('sales:list.col.number'), mobile: 'title' } },
      { id: 'date', header: t('sales:list.col.date'), accessorFn: (row) => row.date, cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.date)}</span>, meta: { sortKey: 'date', kind: 'date', label: t('sales:list.col.date'), mobile: 'subtitle' } },
      { id: 'customer', header: t('sales:list.col.customer'), accessorFn: (row) => row.customer.name, meta: { kind: 'text', label: t('sales:list.col.customer'), mobile: 'detail' } },
      {
        id: 'grandTotal',
        header: t('sales:list.col.grandTotal'),
        accessorFn: (row) => row.grandTotal,
        cell: ({ row }) => <span className="font-medium tabular-nums">{formatMoney(row.original.grandTotal)}</span>,
        meta: { sortKey: 'grandTotal', kind: 'money', label: t('sales:list.col.grandTotal'), mobile: 'detail' },
      },
      { id: 'status', header: t('sales:list.col.status'), accessorFn: (row) => row.status, cell: ({ row }) => <SalesStatusChip status={row.original.status} review={row.original.review} />, meta: { kind: 'status', label: t('sales:list.col.status'), mobile: 'detail' } },
      { id: 'createdBy', header: t('sales:list.col.createdBy'), accessorFn: (row) => row.createdBy.name, meta: { kind: 'text', label: t('sales:list.col.createdBy'), mobile: 'hidden' } },
      { id: 'print', header: t('sales:print.menu'), enableSorting: false, cell: ({ row }) => <PrintSalesDocument type="credit_note" doc={row.original} variant="icon" />, meta: { align: 'right', kind: 'text', label: t('sales:print.menu'), hideable: false, mobile: 'hidden' } },
    ],
    [t],
  );
  const hasFilters = Boolean(status || reviewState || kind || customerId || dateFrom || dateTo || params.search);
  const rows = query.data?.data ?? [];

  const filterFields: FilterField[] = [
    {
      type: 'select',
      name: 'status',
      label: t('sales:list.filter.status'),
      placeholder: t('sales:list.filter.allStatuses'),
      options: SALES_STATUS_FILTERS.map((v) => ({ value: v, label: enumLabel(t, 'salesDocStatus', v) })),
    },
    {
      type: 'select',
      name: 'kind',
      label: t('sales:creditNote.list.kindFilter'),
      placeholder: t('sales:creditNote.list.allKinds'),
      options: KINDS.map((v) => ({ value: v, label: enumLabel(t, 'creditNoteKind', v) })),
    },
    {
      type: 'select',
      name: 'reviewState',
      label: t('sales:list.filter.review'),
      placeholder: t('sales:list.filter.allReview'),
      options: SALES_REVIEW_FILTERS.map((v) => ({ value: v, label: enumLabel(t, 'reviewState', v) })),
    },
    {
      type: 'custom',
      name: 'customerId',
      label: t('sales:list.filter.customer'),
      format: (id) => customers.find(id)?.name ?? '',
      render: ({ value, onChange }) => (
        <SalesCustomerCombobox
          value={customers.find(value)}
          onChange={(c) => {
            customers.remember(c);
            onChange(c?.id ?? null);
          }}
          placeholder={t('sales:list.filter.customer')}
          aria-label={t('sales:list.filter.customer')}
          clearable
        />
      ),
    },
    { type: 'daterange', label: t('sales:list.filter.dates'), from: 'dateFrom', to: 'dateTo' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <DataTable
        columns={columns}
        data={rows}
        loading={query.isLoading}
        sort={params.sort}
        onSortChange={params.setSort}
        getRowId={(row) => row.id}
        tableId="sales.creditNotes"
        columnChooser
        {...(rows.length
          ? { totals: { label: t('sales:list.pageTotal'), cells: { grandTotal: formatMoney(sumMoney(rows.map((r) => r.grandTotal))) } } }
          : {})}
        onRowClick={(row) => void navigate(creditNotePath(row.id))}
        rowClassName={(row) => (row.id === changedId && flash ? (flash === 'changed' ? rowChangedClass : rowSettledClass) : undefined)}
        emptyState={
          <EmptyState
            variant={hasFilters ? 'search' : 'page'}
            title={hasFilters ? t('sales:creditNote.list.noMatch') : t('sales:creditNote.list.emptyTitle')}
            description={hasFilters ? t('sales:list.empty.noMatchBody') : t('sales:creditNote.list.emptyBody')}
            action={
              hasFilters ? (
                <Button type="button" variant="secondary" onClick={params.clearFilters}>
                  {t('common:actions.clearFilters')}
                </Button>
              ) : undefined
            }
          />
        }
        error={
          query.error ? (
            <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('sales:creditNote.list.what')} />
          ) : undefined
        }
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('sales:creditNote.list.searchPlaceholder') }}
        filters={{ fields: filterFields, values: params.filters, onApply: params.setFilters, onClear: params.clearFilters }}
        resultCount={query.data ? t('sales:list.resultCount', { count: query.data.total }) : undefined}
        pagination={tablePages(query.data, params)}
      />
    </div>
  );
}
