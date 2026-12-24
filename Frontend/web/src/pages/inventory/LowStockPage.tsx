import type { LowStockRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useGodownOptions } from '../../entities/godown/index.js';
import { QuantityCell, useInventorySummary, useLowStock } from '../../entities/stock/index.js';
import { useAppTranslation, useInventoryTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { DataTable, EmptyState, StatusChip, TableToolbar } from '../../shared/ui/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * `/inventory/reports/low-stock` (T-1724 D3): items at or below their reorder level, biggest shortfall first
 * (the server's order). Quantities only, no money anywhere, so any `inventory.view` holder may open it. Each
 * item links to its ledger. The godown filter lives in the URL.
 */
export function LowStockPage() {
  const { t } = useInventoryTranslation();
  const { t: tr } = useAppTranslation('reports');
  const summary = useInventorySummary();
  const godowns = useGodownOptions();
  const multiGodown = summary.data?.multiGodown === true;
  const [params, setParams] = useSearchParams();
  const godownParam = params.get('godownId');
  const godownId = multiGodown && godownParam && UUID.test(godownParam) ? godownParam : undefined;
  const query = useLowStock({ godownId });
  const data = query.data;

  const columns = useMemo<ColumnDef<LowStockRow, unknown>[]>(
    () => [
      {
        id: 'item',
        header: t('inventory:stock.col.item'),
        cell: ({ row }) => (
          <Link
            to={`/inventory/stock/${row.original.itemId}${row.original.godownId && godownId ? `?godownId=${row.original.godownId}` : ''}`}
            className={LINK_CLASS}
          >
            {row.original.itemName}
          </Link>
        ),
        meta: { mobile: 'title' },
      },
      { id: 'unit', header: t('inventory:stock.col.unit'), accessorFn: (r) => r.unit, meta: { mobile: 'detail' } },
      {
        id: 'quantity',
        header: t('inventory:reports.col.onHand'),
        cell: ({ row }) => <QuantityCell value={row.original.quantity} />,
        meta: { align: 'right', kind: 'number', mobile: 'detail' },
      },
      {
        id: 'reorderLevel',
        header: t('inventory:stock.col.reorderLevel'),
        cell: ({ row }) => <QuantityCell value={row.original.reorderLevel} />,
        meta: { align: 'right', kind: 'number', mobile: 'detail' },
      },
      {
        id: 'shortfall',
        header: t('inventory:reports.col.shortfall'),
        cell: ({ row }) => <QuantityCell value={row.original.shortfall} className="font-semibold text-warning" />,
        meta: { align: 'right', kind: 'number', mobile: 'detail' },
      },
    ],
    [t, godownId],
  );

  const exportParams: Record<string, unknown> = godownId ? { godownId } : {};
  const total = data?.total ?? 0;

  return (
    <ReportViewer
      reportKey="low_stock"
      subtitle={
        data ? <StatusChip tone="info" dot={false}>{t('inventory:stock.asOfLine', { date: formatDate(data.asOf) })}</StatusChip> : undefined
      }
      params={exportParams}
      summary={data ? [{ label: tr('export.summary.asOf'), value: formatDate(data.asOf) }] : []}
      warnings={data?.meta.warnings}
      isLoading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
      filters={
        multiGodown ? (
          <TableToolbar
            filters={{
              fields: [
                {
                  type: 'select',
                  name: 'godownId',
                  label: t('inventory:godown.select'),
                  placeholder: t('inventory:godown.all'),
                  options: (godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name })),
                },
              ],
              values: { godownId },
              onApply: ({ godownId: id }) =>
                setParams((prev) => {
                  const next = new URLSearchParams(prev);
                  if (id) next.set('godownId', id);
                  else next.delete('godownId');
                  return next;
                }),
            }}
            resultCount={t('inventory:docs.list.resultCount', { count: total })}
          />
        ) : undefined
      }
    >
      <DataTable<LowStockRow>
        tableId="inventory.reports.lowStock"
        columnChooser
        columns={columns}
        data={data?.rows ?? []}
        loading={query.isLoading}
        getRowId={(row) => `${row.godownId ?? ''}:${row.itemId}`}
        emptyState={<EmptyState title={t('inventory:reports.lowEmpty.title')} description={t('inventory:reports.lowEmpty.body')} />}
      />
    </ReportViewer>
  );
}
