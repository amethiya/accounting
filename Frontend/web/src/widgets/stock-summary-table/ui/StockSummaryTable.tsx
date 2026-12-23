import type { StockByGodownResponse, StockRow, StockSummaryResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, Boxes, Wallet } from 'lucide-react';
import { useId, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import { GodownSelect } from '../../../entities/godown/index.js';
import {
  CostMissingIcon,
  LowStockChip,
  QuantityCell,
  useInventorySummary,
  useStockByGodown,
  useStockSummary,
} from '../../../entities/stock/index.js';
import { ExportReportButton } from '../../../features/export-report/index.js';
import { PrintReportButton } from '../../../features/print-report/index.js';
import { ToggleReportFavourite } from '../../../features/toggle-report-favourite/index.js';
import { enumLabel, useAppTranslation, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { formatMoney, formatRate, sumMoney } from '../../../shared/lib/money.js';
import {
  ApiErrorState,
  Checkbox,
  DataTable,
  EmptyState,
  FadeIn,
  FilterBar,
  Input,
  Label,
  Pagination,
  SegmentedControl,
  StatCard,
  StatusChip,
} from '../../../shared/ui/index.js';
import type { FilterChip } from '../../../shared/ui/index.js';
import { useStockFilters } from '../model/useStockFilters.js';

type GodownRow = StockByGodownResponse['rows'][number];

/**
 * The stock summary (T-1207 D3): header strip, toolbar (as-of date, godown, search, low stock
 * only, view switch), and the table. Items view reads `GET /inventory/stock`, the godown-wise
 * view `GET /inventory/stock/by-godown`. Every filter lives in the URL. Value, unit-cost and
 * total columns exist only when the response says `valuesVisible` (D2); otherwise they are not
 * in the table at all.
 */
export function StockSummaryTable() {
  const { t } = useInventoryTranslation();
  const { t: tr } = useAppTranslation('reports');
  const navigate = useNavigate();
  const asOfId = useId();
  const summary = useInventorySummary();
  const filters = useStockFilters();
  const { list } = filters;
  const multiGodown = summary.data?.multiGodown === true;
  // A godown filter or the godown view without the feature on is ignored, not sent.
  const godownId = multiGodown ? filters.godownId : undefined;
  const view = multiGodown ? filters.view : 'items';
  const today = todayIso();

  const itemsQuery = useStockSummary(
    {
      asOf: filters.asOf,
      godownId,
      search: list.search || undefined,
      lowOnly: filters.lowOnly || undefined,
      page: list.page,
      pageSize: list.pageSize,
      sort: (list.sort?.key as 'name' | 'quantity' | 'value' | undefined) ?? 'name',
      order: list.sort?.dir ?? 'asc',
    },
    view === 'items',
  );
  const godownQuery = useStockByGodown(
    { asOf: filters.asOf, godownId, page: list.page, pageSize: list.pageSize },
    view === 'godown',
  );

  const active = view === 'items' ? itemsQuery : godownQuery;
  const itemsData: StockSummaryResponse | undefined = view === 'items' ? itemsQuery.data : undefined;
  const godownData: StockByGodownResponse | undefined = view === 'godown' ? godownQuery.data : undefined;
  const valuesVisible = (itemsData ?? godownData)?.valuesVisible === true;

  const itemColumns = useMemo<ColumnDef<StockRow, unknown>[]>(() => {
    const columns: ColumnDef<StockRow, unknown>[] = [
      {
        id: 'name',
        header: t('inventory:stock.col.item'),
        cell: ({ row }) => (
          <span className="flex flex-col">
            <span className="font-medium">{row.original.name}</span>
            {row.original.code ? <span className="text-xs text-text-subtle">{row.original.code}</span> : null}
          </span>
        ),
        meta: { mobile: 'title', sortKey: 'name', label: t('inventory:stock.col.item') },
      },
      {
        id: 'quantity',
        header: t('inventory:stock.col.quantity'),
        cell: ({ row }) => (
          <span className="inline-flex items-center justify-end gap-2">
            {row.original.belowReorder ? <LowStockChip /> : null}
            <QuantityCell value={row.original.quantity} unit={row.original.unit} />
          </span>
        ),
        meta: { align: 'right', kind: 'number', mobile: 'detail', sortKey: 'quantity' },
      },
      {
        id: 'reorderLevel',
        header: t('inventory:stock.col.reorderLevel'),
        cell: ({ row }) => <QuantityCell value={row.original.reorderLevel} />,
        meta: { align: 'right', kind: 'number', mobile: 'detail' },
      },
    ];
    if (valuesVisible) {
      columns.push(
        {
          id: 'unitCost',
          header: t('inventory:stock.col.unitCost'),
          cell: ({ row }) => (row.original.unitCost === null ? '' : formatRate(row.original.unitCost)),
          meta: { align: 'right', kind: 'money', mobile: 'detail' },
        },
        {
          id: 'value',
          header: t('inventory:stock.col.value'),
          cell: ({ row }) => (
            <span className="inline-flex items-center justify-end gap-2">
              {row.original.costMissing ? <CostMissingIcon /> : null}
              {row.original.value === null ? '' : formatMoney(row.original.value)}
            </span>
          ),
          meta: { align: 'right', kind: 'money', mobile: 'detail', sortKey: 'value' },
        },
      );
    }
    return columns;
  }, [t, valuesVisible]);

  const godownColumns = useMemo<ColumnDef<GodownRow, unknown>[]>(() => {
    const columns: ColumnDef<GodownRow, unknown>[] = [
      { id: 'godown', header: t('inventory:stock.col.godown'), accessorFn: (row) => row.godownName, meta: { mobile: 'subtitle' } },
      { id: 'item', header: t('inventory:stock.col.item'), accessorFn: (row) => row.itemName, meta: { mobile: 'title' } },
      { id: 'unit', header: t('inventory:stock.col.unit'), accessorFn: (row) => row.unit, meta: { mobile: 'detail' } },
      {
        id: 'quantity',
        header: t('inventory:stock.col.quantity'),
        cell: ({ row }) => <QuantityCell value={row.original.quantity} />,
        meta: { align: 'right', kind: 'number', mobile: 'detail' },
      },
    ];
    if (valuesVisible) {
      columns.push({
        id: 'value',
        header: t('inventory:stock.col.value'),
        cell: ({ row }) => (row.original.value === null ? '' : formatMoney(row.original.value)),
        meta: { align: 'right', kind: 'money', mobile: 'detail' },
      });
    }
    return columns;
  }, [t, valuesVisible]);

  const hasFilters = Boolean(list.search) || filters.lowOnly || Boolean(godownId);
  const filterSuffix = godownId ? `?godownId=${godownId}` : '';
  const total = view === 'items' ? (itemsData?.total ?? 0) : (godownData?.total ?? 0);
  const pageSize = view === 'items' ? (itemsData?.pageSize ?? list.pageSize) : (godownData?.pageSize ?? list.pageSize);
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));

  if (active.isError) {
    return <ApiErrorState error={active.error} onRetry={() => void active.refetch()} what={t('inventory:stock.what')} />;
  }

  const asOfShown = (itemsData ?? godownData)?.asOf ?? filters.asOf ?? today;

  const chips: FilterChip[] = [];
  if (filters.lowOnly && view === 'items') {
    chips.push({ key: 'low', label: t('inventory:stock.lowOnly'), onRemove: () => filters.setLowOnly(false) });
  }
  if (godownId) {
    chips.push({ key: 'godown', label: t('inventory:stock.chip.godown'), onRemove: () => filters.setGodownId(undefined) });
  }
  if (filters.asOf) {
    chips.push({
      key: 'asOf',
      label: t('inventory:stock.chip.asOf', { date: formatDate(filters.asOf) }),
      onRemove: () => filters.setAsOf(undefined),
    });
  }
  // The value total sums only the rows on this page (design system section 6); shown only when values are visible.
  const pageValueTotal =
    view === 'items' && valuesVisible && itemsData && itemsData.items.length > 0
      ? sumMoney(itemsData.items.flatMap((r) => (r.value === null ? [] : [r.value])))
      : null;

  // T-1724 D4: Export and Print send what the page is showing (never the page number). Each button shows only
  // when the report catalogue allows it for this user; the server leaves value columns out without `accounting.view`.
  const actionsLabel = tr('viewer.actions');
  const reportKey = view === 'items' ? 'stock_summary' : 'godown_stock';
  const exportParams: Record<string, unknown> =
    view === 'items'
      ? {
          ...(filters.asOf ? { asOf: filters.asOf } : {}),
          ...(godownId ? { godownId } : {}),
          ...(list.search ? { search: list.search } : {}),
          ...(filters.lowOnly ? { lowOnly: true } : {}),
        }
      : { ...(filters.asOf ? { asOf: filters.asOf } : {}), ...(godownId ? { godownId } : {}) };
  const exportSummary = [
    { label: tr('export.summary.asOf'), value: formatDate(asOfShown) },
    { label: tr('export.summary.view'), value: t(view === 'items' ? 'inventory:stock.view.items' : 'inventory:stock.view.godown') },
    ...(list.search && view === 'items' ? [{ label: tr('export.summary.search'), value: list.search }] : []),
    ...(filters.lowOnly && view === 'items' ? [{ label: t('inventory:stock.lowOnly'), value: t('inventory:reports.yes') }] : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-end gap-2" role="group" aria-label={actionsLabel}>
        <ToggleReportFavourite reportKey={reportKey} variant="button" />
        <ExportReportButton reportKey={reportKey} title={tr(`items.${reportKey}.title`)} params={exportParams} summary={exportSummary} />
        <PrintReportButton reportKey={reportKey} params={exportParams} />
      </div>
      {view === 'items' ? (
        <div
          className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${valuesVisible ? 'xl:grid-cols-4' : 'xl:grid-cols-2'}`}
          data-testid="stock-header"
        >
          <StatCard tone="primary"
            icon={Boxes}
            label={t('inventory:stock.header.items')}
            loading={!itemsData}
            value={<span data-testid="stock-item-count">{itemsData?.totals.itemCount ?? '—'}</span>}
          />
          <StatCard
            icon={AlertTriangle}
            label={t('inventory:stock.header.lowStock')}
            loading={!itemsData}
            value={<span data-testid="stock-low-count">{itemsData?.totals.lowStockCount ?? '—'}</span>}
            {...(itemsData && itemsData.totals.lowStockCount > 0
              ? { status: <StatusChip tone="warning" dot={false}>{t('inventory:stock.lowChip')}</StatusChip> }
              : {})}
          />
          {itemsData?.valuesVisible && itemsData.totals.totalValue !== null ? (
            <StatCard tone="success"
              icon={Wallet}
              label={t('inventory:stock.header.totalValue')}
              value={<span data-testid="stock-total-value">{formatMoney(itemsData.totals.totalValue)}</span>}
            />
          ) : null}
          {itemsData?.valuesVisible ? (
            <StatCard tone="info"
              label={t('inventory:stock.header.method')}
              value={
                <span data-testid="stock-method" className="text-xl">
                  {enumLabel(t, 'valuationMethod', itemsData.method)}
                </span>
              }
            />
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        <FilterBar
          {...(view === 'items'
            ? { search: { value: list.searchInput, onChange: list.setSearchInput, placeholder: t('inventory:stock.searchPlaceholder') } }
            : {})}
          chips={chips}
          onClearAll={() => {
            filters.setLowOnly(false);
            filters.setGodownId(undefined);
            filters.setAsOf(undefined);
            list.setSearchInput('');
          }}
          resultCount={t('inventory:docs.list.resultCount', { count: total })}
        >
          <div className="flex flex-col gap-1 md:flex-row md:items-center md:gap-2">
            <Label htmlFor={asOfId}>{t('inventory:stock.asOf')}</Label>
            <Input
              id={asOfId}
              type="date"
              value={filters.asOf ?? today}
              max={today}
              className="h-9 w-full text-sm md:w-40"
              onChange={(e) => filters.setAsOf(e.target.value && e.target.value !== today ? e.target.value : undefined)}
            />
          </div>
          {multiGodown ? (
            <div className="flex flex-col gap-1 md:w-48">
              <Label className="md:sr-only">{t('inventory:godown.select')}</Label>
              <GodownSelect value={godownId} onChange={filters.setGodownId} />
            </div>
          ) : null}
          {view === 'items' ? (
            <Checkbox
              label={t('inventory:stock.lowOnly')}
              checked={filters.lowOnly}
              onChange={(e) => filters.setLowOnly(e.target.checked)}
            />
          ) : null}
          {multiGodown ? (
            <SegmentedControl
              aria-label={t('inventory:stock.view.label')}
              options={[
                { value: 'items', label: t('inventory:stock.view.items') },
                { value: 'godown', label: t('inventory:stock.view.godown') },
              ]}
              value={view}
              onValueChange={(v) => filters.setView(v === 'godown' ? 'godown' : 'items')}
            />
          ) : null}
        </FilterBar>
        <p className="text-sm text-text-muted">{t('inventory:stock.asOfLine', { date: formatDate(asOfShown) })}</p>
      </div>

      <FadeIn className="flex flex-col gap-3">
        {view === 'items' ? (
          <DataTable<StockRow>
            tableId="inventory.stock"
            columnChooser
            columns={itemColumns}
            data={itemsData?.items ?? []}
            loading={itemsQuery.isLoading}
            sort={list.sort}
            onSortChange={list.setSort}
            getRowId={(row) => row.itemId}
            onRowClick={(row) => void navigate(`/inventory/stock/${row.itemId}${filterSuffix}`)}
            {...(pageValueTotal !== null ? { totals: { label: t('inventory:stock.pageTotal'), cells: { value: formatMoney(pageValueTotal) } } } : {})}
            emptyState={
              hasFilters ? (
                <EmptyState variant="search" title={t('inventory:stock.noResults.title')} description={t('inventory:stock.noResults.body')} />
              ) : (
                <EmptyState title={t('inventory:stock.empty.title')} description={t('inventory:stock.empty.body')} />
              )
            }
          />
        ) : (
          <DataTable<GodownRow>
            tableId="inventory.stock.godown"
            columnChooser
            columns={godownColumns}
            data={godownData?.rows ?? []}
            loading={godownQuery.isLoading}
            sort={null}
            onSortChange={() => undefined}
            getRowId={(row) => `${row.godownId}:${row.itemId}`}
            onRowClick={(row) => void navigate(`/inventory/stock/${row.itemId}?godownId=${row.godownId}`)}
            emptyState={<EmptyState title={t('inventory:stock.empty.title')} description={t('inventory:stock.empty.body')} />}
          />
        )}
        {total > 0 || active.isLoading ? (
          <Pagination
            page={list.page}
            pageSize={pageSize}
            total={total}
            totalPages={totalPages}
            onPageChange={list.setPage}
            onPageSizeChange={list.setPageSize}
          />
        ) : null}
      </FadeIn>
    </div>
  );
}
