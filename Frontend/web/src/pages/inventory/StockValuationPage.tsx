import type { StockValuationRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { useGodownOptions } from '../../entities/godown/index.js';
import { CostMissingIcon, QuantityCell, useInventorySummary, useStockValuation } from '../../entities/stock/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { enumLabel, useAppTranslation, useInventoryTranslation } from '../../shared/i18n/index.js';
import { formatDate, isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney, formatRate } from '../../shared/lib/money.js';
import { Alert, DataTable, EmptyState, StatusChip, tablePages, TableToolbar } from '../../shared/ui/index.js';
import type { FilterField } from '../../shared/ui/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILTER_KEYS = ['asOf', 'godownId'] as const;

/**
 * `/inventory/reports/valuation` (T-1724 D2): stock value as on a date. Every column is a value, so the page needs
 * `accounting.view` (Q-INV-08 A); without it the no-access state shows and nothing is requested. Filters (as-of date,
 * godown, search, page) live in the URL, so the closing-stock link from the balance sheet and trial balance
 * (`?asOf=`) lands on the right date. The total row is the server's total for the whole report, not the page.
 */
export function StockValuationPage() {
  const { t } = useAppTranslation('reports');
  const allowed = usePermission('accounting.view');
  if (!allowed) {
    return <EmptyState title={t('viewer.noAccess.title')} description={t('viewer.noAccess.body')} />;
  }
  return <StockValuationBody />;
}

function StockValuationBody() {
  const { t } = useInventoryTranslation();
  const { t: tr } = useAppTranslation('reports');
  const summary = useInventorySummary();
  const godowns = useGodownOptions();
  const multiGodown = summary.data?.multiGodown === true;
  const list = useListQueryParams({ allowedSortKeys: [] as const, filterKeys: FILTER_KEYS, defaultPageSize: 50 });
  const today = todayIso();
  const asOf = isIsoDate(list.filters.asOf) ? list.filters.asOf : undefined;
  const godownParam = list.filters.godownId;
  const godownId = multiGodown && godownParam && UUID.test(godownParam) ? godownParam : undefined;
  const search = list.search || undefined;

  const query = useStockValuation({ asOf, godownId, search, page: list.page, pageSize: list.pageSize });
  const data = query.data;
  const shownAsOf = data?.asOf ?? asOf ?? today;

  const columns = useMemo<ColumnDef<StockValuationRow, unknown>[]>(
    () => [
      {
        id: 'item',
        header: t('inventory:stock.col.item'),
        cell: ({ row: { original: r } }) => (
          <span className="flex flex-col">
            {r.itemName}
            {r.ownMethod ? <span className="text-xs text-text-muted">{t('inventory:valuation.itemOwn', { method: enumLabel(t, 'valuationMethod', r.ownMethod) })}</span> : null}
          </span>
        ),
        meta: { mobile: 'title' },
      },
      { id: 'unit', header: t('inventory:stock.col.unit'), accessorFn: (r) => r.unit, meta: { mobile: 'detail' } },
      {
        id: 'quantity',
        header: t('inventory:stock.col.quantity'),
        cell: ({ row }) => <QuantityCell value={row.original.quantity} />,
        meta: { align: 'right', kind: 'number', mobile: 'detail' },
      },
      {
        id: 'unitCost',
        header: t('inventory:stock.col.unitCost'),
        cell: ({ row }) => formatRate(row.original.unitCost),
        meta: { align: 'right', kind: 'money', mobile: 'detail' },
      },
      {
        id: 'value',
        header: t('inventory:stock.col.value'),
        cell: ({ row }) => (
          <span className="inline-flex items-center justify-end gap-2">
            {row.original.costMissing ? <CostMissingIcon /> : null}
            {formatMoney(row.original.value)}
          </span>
        ),
        meta: { align: 'right', kind: 'money', mobile: 'detail' },
      },
      {
        id: 'costMissing',
        header: t('inventory:reports.col.costFlag'),
        cell: ({ row }) =>
          row.original.costMissing ? (
            <span title={t('inventory:reports.costMissingTip')}>
              <StatusChip tone="warning" dot={false}>{t('inventory:reports.costMissing')}</StatusChip>
            </span>
          ) : null,
        meta: { mobile: 'detail' },
      },
    ],
    [t],
  );

  const exportParams: Record<string, unknown> = {
    ...(asOf ? { asOf } : {}),
    ...(godownId ? { godownId } : {}),
    ...(search ? { search } : {}),
  };
  const exportSummary = [
    { label: tr('export.summary.asOf'), value: formatDate(shownAsOf) },
    ...(data ? [{ label: t('inventory:stock.header.method'), value: enumLabel(t, 'valuationMethod', data.method) }] : []),
    ...(search ? [{ label: tr('export.summary.search'), value: search }] : []),
  ];

  const filterFields: FilterField[] = [
    { type: 'date', name: 'asOf', label: t('inventory:stock.asOf'), max: today },
    {
      type: 'select',
      name: 'godownId',
      hidden: !multiGodown,
      label: t('inventory:godown.select'),
      placeholder: t('inventory:godown.all'),
      options: (godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name })),
    },
  ];

  return (
    <ReportViewer
      reportKey="stock_valuation"
      subtitle={
        <>
          <StatusChip tone="info" dot={false}>{t('inventory:stock.asOfLine', { date: formatDate(shownAsOf) })}</StatusChip>
          {data ? (
            <StatusChip tone="neutral" dot={false}>
              {t('inventory:reports.method', { method: enumLabel(t, 'valuationMethod', data.method) })}
            </StatusChip>
          ) : null}
        </>
      }
      params={exportParams}
      summary={exportSummary}
      warnings={data?.meta.warnings}
      isLoading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
      filters={
        <TableToolbar
          search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('inventory:stock.searchPlaceholder') }}
          filters={{ fields: filterFields, values: { asOf, godownId }, onApply: list.setFilters }}
          resultCount={t('inventory:docs.list.resultCount', { count: data?.total ?? 0 })}
        />
      }
    >
      <div className="flex flex-col gap-3">
        {data && data.totals.costMissingCount > 0 ? (
          <Alert tone="warning" title={t('inventory:reports.costMissingBanner', { count: data.totals.costMissingCount })} />
        ) : null}
        <DataTable<StockValuationRow>
          tableId="inventory.reports.valuation"
          columnChooser
          columns={columns}
          data={data?.rows ?? []}
          loading={query.isLoading}
          pagination={tablePages(data && { ...data, totalPages: Math.ceil(data.total / data.pageSize) }, list)}
          getRowId={(row) => row.itemId}
          {...(data && data.rows.length > 0
            ? { totals: { label: t('inventory:reports.total'), cells: { value: formatMoney(data.totals.value) } } }
            : {})}
          emptyState={<EmptyState title={t('inventory:stock.empty.title')} description={t('inventory:stock.empty.body')} />}
        />
      </div>
    </ReportViewer>
  );
}
