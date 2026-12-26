import { STOCK_SPEEDS } from '@books/shared';
import type { StockSpeed, StockSpeedRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useStockSpeed } from '../../entities/report/index.js';
import { QuantityCell, useFinancialYearStartMonth } from '../../entities/stock/index.js';
import { ReportFilterBar, ReportPeriodMeta, ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { useAccountingTranslation, useAppTranslation, useInventoryTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { DataTable, EmptyState, Label, Select, StatusChip } from '../../shared/ui/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

const TONE = { fast: 'success', normal: 'info', slow: 'warning', not_moving: 'danger' } as const satisfies Record<StockSpeed, string>;
/** Limits offered for "fast" and "slow", in days. */
const FAST = ['7', '15', '30', '45', '60'] as const;
const SLOW = ['60', '90', '120', '180', '365'] as const;

function DaysSelect({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  const { t } = useInventoryTranslation();
  return (
    <div className="flex flex-col gap-1">
      <Label>{label}</Label>
      <Select aria-label={label} options={options.map((v) => ({ value: v, label: t('inventory:speed.days', { count: Number(v) }) }))} value={value} onValueChange={onChange} className="h-9 w-36 text-sm" />
    </div>
  );
}

/**
 * `/inventory/reports/speed` (T-6702): how much of each item goes out, how long what is left will last, and what does not
 * move at all. Quantities only, so everyone who may see stock may open it. Everything chosen lives in the address.
 */
export function StockSpeedPage() {
  const { t } = useInventoryTranslation();
  const { t: tr } = useAppTranslation('reports');
  const { t: ta } = useAccountingTranslation();
  const startMonth = useFinancialYearStartMonth() ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const [url, setUrl] = useSearchParams();
  const pick = <T extends string>(name: string, allowed: readonly T[]): T | undefined => allowed.find((v) => v === url.get(name));
  const speed = pick('speed', STOCK_SPEEDS);
  const fastDays = pick('fast', FAST) ?? '30';
  const slowDays = pick('slow', SLOW) ?? '90';
  const set = (name: string, value: string | undefined) =>
    setUrl((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(name, value);
      else next.delete(name);
      return next;
    });

  const params = { ...range, fastDays: Number(fastDays), slowDays: Number(slowDays), ...(speed ? { speed } : {}) };
  const query = useStockSpeed(params);
  const data = query.data;

  const columns = useMemo<ColumnDef<StockSpeedRow, unknown>[]>(() => {
    const quantity = (id: 'opening' | 'inward' | 'outward' | 'closing' | 'perDay'): ColumnDef<StockSpeedRow, unknown> => ({
      id,
      header: t(`inventory:speed.col.${id}`),
      cell: ({ row }) => <QuantityCell value={row.original[id]} />,
      meta: { align: 'right', kind: 'number', mobile: 'detail' },
    });
    return [
      {
        id: 'item',
        header: t('inventory:stock.col.item'),
        cell: ({ row }) => (
          <Link to={`/inventory/stock/${row.original.itemId}`} className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {row.original.itemName}
          </Link>
        ),
        meta: { mobile: 'title' },
      },
      {
        id: 'speed',
        header: t('inventory:speed.col.speed'),
        cell: ({ row }) => <StatusChip tone={TONE[row.original.speed]}>{t(`inventory:speed.kind.${row.original.speed}`)}</StatusChip>,
        meta: { kind: 'status', mobile: 'subtitle' },
      },
      { id: 'unit', header: t('inventory:stock.col.unit'), accessorFn: (r) => r.unit, meta: { mobile: 'detail' } },
      quantity('opening'),
      quantity('inward'),
      quantity('outward'),
      quantity('closing'),
      quantity('perDay'),
      { id: 'daysLeft', header: t('inventory:speed.col.daysLeft'), accessorFn: (r) => r.daysLeft ?? '', meta: { align: 'right', kind: 'number', mobile: 'detail' } },
      { id: 'lastOutOn', header: t('inventory:speed.col.lastOutOn'), accessorFn: (r) => (r.lastOutOn ? formatDate(r.lastOutOn) : t('inventory:speed.never')), meta: { mobile: 'detail' } },
    ];
  }, [t]);

  return (
    <ReportViewer
      reportKey="stock_speed"
      subtitle={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
      params={params}
      summary={[
        { label: tr('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
        { label: t('inventory:speed.col.speed'), value: speed ? t(`inventory:speed.kind.${speed}`) : t('inventory:speed.all') },
      ]}
      warnings={data?.meta.warnings}
      isLoading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
      filters={
        <ReportFilterBar summary={ta('accounting:range.summary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
          <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <Label>{t('inventory:speed.col.speed')}</Label>
              <Select
                aria-label={t('inventory:speed.col.speed')}
                options={[
                  { value: 'all', label: t('inventory:speed.all') },
                  ...STOCK_SPEEDS.map((v) => ({ value: v, label: data ? `${t(`inventory:speed.kind.${v}`)} (${data.counts[v]})` : t(`inventory:speed.kind.${v}`) })),
                ]}
                value={speed ?? 'all'}
                onValueChange={(v) => set('speed', v === 'all' ? undefined : v)}
                className="h-9 w-44 text-sm"
              />
            </div>
            <DaysSelect label={t('inventory:speed.fastIf')} value={fastDays} options={FAST} onChange={(v) => set('fast', v)} />
            <DaysSelect label={t('inventory:speed.slowIf')} value={slowDays} options={SLOW} onChange={(v) => set('slow', v)} />
          </div>
        </ReportFilterBar>
      }
    >
      <p className="text-sm text-text-muted">{t('inventory:speed.hint')}</p>
      <DataTable<StockSpeedRow>
        tableId="inventory.reports.speed"
        columnChooser
        columns={columns}
        data={data?.rows ?? []}
        loading={query.isLoading}
        getRowId={(row) => row.itemId}
        emptyState={<EmptyState title={t('inventory:speed.empty')} description={tr('registers.empty.body')} />}
      />
    </ReportViewer>
  );
}
