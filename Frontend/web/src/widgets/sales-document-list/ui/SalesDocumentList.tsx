import type { SalesDocumentSummary } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { SettlementCell, useSettlements } from '../../../entities/banking-document/index.js';
import {
  DERIVED_STATUS_VALUES,
  DerivedStatusChip,
  DocumentNumber,
  SALES_FILTER_KEYS,
  SALES_REVIEW_FILTERS,
  SALES_SORT_KEYS,
  SALES_STATUS_FILTERS,
  SalesCustomerCombobox,
  SalesStatusChip,
  parseDerivedStatus,
  parseSalesDate,
  parseSalesId,
  parseSalesReviewState,
  parseSalesStatus,
  salesDocumentPath,
  useSalesDocumentList,
} from '../../../entities/sales-document/index.js';
import type { SalesCustomerOption, SalesSortKey } from '../../../entities/sales-document/index.js';
import { ConvertChallansAction } from '../../../features/convert-sales-document/index.js';
import { PrintSalesDocument } from '../../../features/print-sales-document/index.js';
import type { SalesSegmentType } from '../../../shared/api/sales.js';
import { useListQueryParams } from '../../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { usePickedOptions } from '../../../shared/hooks/usePickedOptions.js';
import { enumLabel, stateName, useBankingTranslation, useSalesTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { Button, DataTable, EmptyState, ReportErrorState, rowChangedClass, rowSettledClass, StatusChip, tablePages } from '../../../shared/ui/index.js';
import type { FilterField } from '../../../shared/ui/index.js';

export interface SalesDocumentListProps {
  /** The document type listed: invoices, or (T-1312) quotations, orders and challans. T-1313 adds its own. */
  type?: SalesSegmentType | undefined;
}

const TABLE_IDS = { sales_invoice: 'sales.invoices', quotation: 'sales.quotations', proforma_invoice: 'sales.proformas', sales_order: 'sales.orders', delivery_challan: 'sales.challans' } as const;
const KEY_OF = { quotation: 'quotation', proforma_invoice: 'proforma', sales_order: 'order', delivery_challan: 'challan' } as const;

/**
 * The sales document list (T-1311 D3 for invoices; T-1312 D2 adds the derived-status chip and filter for quotations,
 * orders and challans, and multi-select "Create invoice" for challans). The invoice list: number (or "Draft"), date, customer, place of supply, grand total (right-aligned), due
 * date with an "Overdue" chip when a posted invoice is past due, status chip and who created it. Filters (status, review
 * state, customer, date range, search, overdue), sort and paging all live in the URL; a document saved a moment ago
 * flashes once when the user comes back to the list.
 */
export function SalesDocumentList({ type = 'sales_invoice' }: SalesDocumentListProps) {
  const { t } = useSalesTranslation();
  const invoice = type === 'sales_invoice';
  const orderType = type === 'sales_invoice' ? null : type;
  const k = orderType ? KEY_OF[orderType] : null;
  const text = {
    description: k ? t(`sales:${k}.list.description`) : t('sales:list.description'),
    new: k ? t(`sales:${k}.list.new`) : t('sales:list.new'),
    search: k ? t(`sales:${k}.list.searchPlaceholder`) : t('sales:list.searchPlaceholder'),
    what: k ? t(`sales:${k}.list.what`) : t('sales:list.what'),
    emptyTitle: k ? t(`sales:${k}.list.emptyTitle`) : t('sales:list.empty.title'),
    emptyBody: k ? t(`sales:${k}.list.emptyBody`) : t('sales:list.empty.body'),
    noMatch: k ? t(`sales:${k}.list.noMatch`) : t('sales:list.empty.noMatch'),
    derivedColumn: k ? t(`sales:${k}.list.derivedColumn`) : '',
    derivedFilter: k ? t(`sales:${k}.list.derivedFilter`) : '',
    allDerived: k ? t(`sales:${k}.list.allDerived`) : '',
  };
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const navigate = useNavigate();
  const location = useLocation();
  const params = useListQueryParams({ allowedSortKeys: SALES_SORT_KEYS, filterKeys: SALES_FILTER_KEYS });

  const status = parseSalesStatus(params.filters['status']);
  const reviewState = parseSalesReviewState(params.filters['reviewState']);
  const customerId = parseSalesId(params.filters['customerId']);
  const dateFrom = parseSalesDate(params.filters['dateFrom']);
  const dateTo = parseSalesDate(params.filters['dateTo']);
  const overdue = invoice && params.filters['overdue'] === 'true';
  const derived = (orderType ? parseDerivedStatus(orderType, params.filters['derivedStatus']) : undefined);
  // The picked customer's label is held here; after a reload the URL still filters but the label reads generically.
  const customers = usePickedOptions<SalesCustomerOption>((id) => ({ id, name: t('sales:list.filter.customerActive'), gstin: null, stateCode: '', creditDays: null }));

  const query = useSalesDocumentList(type, {
    page: params.page,
    pageSize: params.pageSize,
    ...(status ? { status } : {}),
    ...(reviewState ? { reviewState } : {}),
    ...(customerId ? { customerId } : {}),
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
    ...(overdue ? { overdue: true } : {}),
    ...(derived ? { derivedStatus: derived } : {}),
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

  // Selection is per page and per filter: any change of either starts afresh.
  useEffect(() => {
    setSelected(new Set());
  }, [params.page, params.pageSize, status, reviewState, customerId, dateFrom, dateTo, derived, params.search, type]);

  // The Payment column (T-1612 D2): one settlements call for the posted invoices on this page; a failed call leaves it blank.
  const { t: tBanking } = useBankingTranslation();
  const canSeePayments = usePermission('sales.view');
  const pageRows = query.data?.data;
  const postedIds = useMemo(() => (invoice ? (pageRows ?? []).filter((r) => r.status === 'posted').map((r) => r.id).slice(0, 100) : []), [invoice, pageRows]);
  const settlements = useSettlements('sales_invoice', postedIds, invoice && canSeePayments).data;

  const today = todayIso();
  const columns = useMemo<ColumnDef<SalesDocumentSummary, unknown>[]>(() => {
    const dueColumn: ColumnDef<SalesDocumentSummary, unknown> = {
      id: 'dueDate',
      header: t('sales:list.col.dueDate'),
      accessorFn: (row) => row.dueDate ?? '',
      cell: ({ row }) => {
        const due = row.original.dueDate;
        if (!due) return '—';
        const late = row.original.status === 'posted' && due < today;
        return (
          <span className="inline-flex items-center gap-2">
            <span className="tabular-nums">{formatDate(due)}</span>
            {late ? <StatusChip tone="danger">{t('sales:list.overdue')}</StatusChip> : null}
          </span>
        );
      },
      meta: { sortKey: 'dueDate', kind: 'date', label: t('sales:list.col.dueDate'), mobile: 'detail' },
    };
    const derivedColumn: ColumnDef<SalesDocumentSummary, unknown> = {
      id: 'derivedStatus',
      header: text.derivedColumn,
      accessorFn: (row) => row.derivedStatus ?? '',
      cell: ({ row }) => <DerivedStatusChip type={type} value={row.original.derivedStatus} />,
      meta: { kind: 'status', label: text.derivedColumn, mobile: 'detail' },
    };
    return [
      {
        id: 'number',
        header: t('sales:list.col.number'),
        accessorFn: (row) => row.number ?? '',
        cell: ({ row }) => <DocumentNumber number={row.original.number} />,
        meta: { sortKey: 'number', kind: 'text', label: t('sales:list.col.number'), mobile: 'title' },
      },
      {
        id: 'date',
        header: t('sales:list.col.date'),
        accessorFn: (row) => row.date,
        cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.date)}</span>,
        meta: { sortKey: 'date', kind: 'date', label: t('sales:list.col.date'), mobile: 'subtitle' },
      },
      {
        id: 'customer',
        header: t('sales:list.col.customer'),
        accessorFn: (row) => row.customer.name,
        meta: { kind: 'text', label: t('sales:list.col.customer'), mobile: 'detail' },
      },
      {
        id: 'placeOfSupply',
        header: t('sales:list.col.placeOfSupply'),
        accessorFn: (row) => row.placeOfSupply,
        cell: ({ row }) => stateName(t, row.original.placeOfSupply),
        meta: { kind: 'text', label: t('sales:list.col.placeOfSupply'), mobile: 'hidden' },
      },
      {
        id: 'grandTotal',
        header: t('sales:list.col.grandTotal'),
        accessorFn: (row) => row.grandTotal,
        cell: ({ row }) => <span className="font-medium tabular-nums">{formatMoney(row.original.grandTotal)}</span>,
        meta: { sortKey: 'grandTotal', kind: 'money', label: t('sales:list.col.grandTotal'), mobile: 'detail' },
      },
      ...(invoice ? [dueColumn] : [derivedColumn]),
      ...(invoice && canSeePayments
        ? [
            {
              id: 'payment',
              header: tBanking('banking:payments.col.payment'),
              enableSorting: false,
              cell: ({ row }) => (row.original.status === 'posted' ? <SettlementCell view={settlements?.get(row.original.id)} /> : null),
              meta: { kind: 'text', label: tBanking('banking:payments.col.payment'), mobile: 'detail' },
            } satisfies ColumnDef<SalesDocumentSummary, unknown>,
          ]
        : []),
      {
        id: 'status',
        header: t('sales:list.col.status'),
        accessorFn: (row) => row.status,
        cell: ({ row }) => <SalesStatusChip status={row.original.status} review={row.original.review} />,
        meta: { kind: 'status', label: t('sales:list.col.status'), mobile: 'detail' },
      },
      {
        id: 'createdBy',
        header: t('sales:list.col.createdBy'),
        accessorFn: (row) => row.createdBy.name,
        meta: { kind: 'text', label: t('sales:list.col.createdBy'), mobile: 'hidden' },
      },
      {
        id: 'print',
        header: t('sales:print.menu'),
        enableSorting: false,
        cell: ({ row }) => <PrintSalesDocument type={type} doc={row.original} variant="icon" />,
        meta: { align: 'right', kind: 'text', label: t('sales:print.menu'), hideable: false, mobile: 'hidden' },
      },
    ];
  }, [t, tBanking, today, invoice, type, text.derivedColumn, canSeePayments, settlements]);
  const hasFilters = Boolean(status || reviewState || customerId || dateFrom || dateTo || overdue || derived || params.search);
  const rows = query.data?.data ?? [];
  const challans = type === 'delivery_challan';
  const tableId = TABLE_IDS[type];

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
      name: 'reviewState',
      label: t('sales:list.filter.review'),
      placeholder: t('sales:list.filter.allReview'),
      options: SALES_REVIEW_FILTERS.map((v) => ({ value: v, label: enumLabel(t, 'reviewState', v) })),
    },
    {
      type: 'select',
      name: 'derivedStatus',
      hidden: !orderType,
      label: text.derivedFilter,
      placeholder: text.allDerived,
      options: orderType
        ? DERIVED_STATUS_VALUES[orderType].map((v) => ({
            value: v,
            label: t(`enums:salesDerivedStatus.${orderType}.${v}` as never) as string,
          }))
        : [],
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
    { type: 'checkbox', hidden: !invoice, name: 'overdue', label: t('sales:list.filter.overdue') },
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
        {...(challans
          ? {
              selection: {
                selectedIds: selected,
                onSelectedIdsChange: setSelected,
                isRowSelectable: (row: SalesDocumentSummary) => row.status === 'issued' && row.derivedStatus !== 'invoiced',
                getRowLabel: (row: SalesDocumentSummary) =>
                  t('sales:challan.list.selectRow', { number: row.number ?? '', customer: row.customer.name }),
                selectAllLabel: t('sales:challan.list.selectAll'),
              },
            }
          : {})}
        tableId={tableId}
        columnChooser
        {...(rows.length
          ? { totals: { label: t('sales:list.pageTotal'), cells: { grandTotal: formatMoney(sumMoney(rows.map((r) => r.grandTotal))) } } }
          : {})}
        onRowClick={(row) => void navigate(salesDocumentPath(type, row.id))}
        rowClassName={(row) => (row.id === changedId && flash ? (flash === 'changed' ? rowChangedClass : rowSettledClass) : undefined)}
        emptyState={
          <EmptyState
            variant={hasFilters ? 'search' : 'page'}
            title={hasFilters ? text.noMatch : text.emptyTitle}
            description={hasFilters ? t('sales:list.empty.noMatchBody') : text.emptyBody}
            action={
              hasFilters ? (
                <Button type="button" variant="secondary" onClick={params.clearFilters}>
                  {t('common:actions.clearFilters')}
                </Button>
              ) : undefined
            }
          />
        }
        error={query.error ? <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={text.what} /> : undefined}
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: text.search }}
        filters={{ fields: filterFields, values: params.filters, onApply: params.setFilters, onClear: params.clearFilters }}
        notice={
          challans && selected.size > 0 ? (
            <div
              className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface-muted px-3 py-2"
              role="region"
              aria-label={t('sales:challan.list.selection')}
            >
              <span className="text-sm font-medium text-text">{t('sales:challan.list.selected', { count: selected.size })}</span>
              <ConvertChallansAction
                challans={rows.filter((r) => selected.has(r.id))}
                onConverted={(result) =>
                  void navigate(salesDocumentPath('sales_invoice', result.document.id), {
                    state: { outcome: 'draft', changedId: result.document.id, warnings: result.warnings },
                  })
                }
              />
              <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                {t('sales:challan.list.clearSelection')}
              </Button>
            </div>
          ) : undefined
        }
        resultCount={query.data ? t('sales:list.resultCount', { count: query.data.total }) : undefined}
        pagination={tablePages(query.data, params)}
      />
    </div>
  );
}
