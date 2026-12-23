import type { DashboardChart } from '@books/shared';

import type { ChartLook } from './charts.js';
import { useChartWords } from './useChartWords.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatMoney, formatMoneyCompact } from '../../shared/lib/money.js';
import { BarChart, ChartLegend, DonutChart, LineChart } from '../../shared/ui/index.js';

/** Draws any dashboard chart. `Number()` only places the marks; every sum was worked out on the server. */
export default function ChartDrawing({ chart, look, title }: { chart: DashboardChart; look: ChartLook; title: string }) {
  const { i18n } = useAppTranslation('dashboard');
  const { rowName, seriesName, axisName } = useChartWords(chart);
  const isMoney = chart.unit === 'money';
  const names = new Map(chart.rows.map((row) => [row.id, rowName(row)]));
  const series = chart.series.map((key) => ({ key, label: seriesName(key), color: look.colors?.[key] }));

  const common = {
    data: chart.rows.map((row) => ({
      id: row.id,
      ...Object.fromEntries(chart.series.flatMap((key, i) => (row.values[i] == null ? [] : [[key, Number(row.values[i])]]))),
    })),
    categoryKey: 'id',
    categoryFormatter: (id: string) => names.get(id) ?? id,
    categoryLabel: axisName,
    valueFormatter: (value: number) => (isMoney ? formatMoney(value.toFixed(2)) : new Intl.NumberFormat(i18n.language).format(value)),
    axisFormatter: isMoney ? (value: number) => formatMoneyCompact(String(Math.round(value)), i18n.language) : undefined,
    wholeNumbers: !isMoney,
    ariaLabel: title,
  };

  if (look.form === 'donut') {
    const slices = chart.rows.map((row) => ({ key: row.id, label: rowName(row), color: look.colors?.[row.id], value: common.valueFormatter(Number(row.values[0])) }));
    return (
      <div className="flex h-full items-center gap-4">
        <div className="h-full min-w-0 flex-1">
          <DonutChart {...common} valueKey={chart.series[0] ?? ''} valueLabel={series[0]?.label} sliceColors={look.colors} />
        </div>
        <ChartLegend items={slices} className="max-w-[50%] flex-col" />
      </div>
    );
  }

  const horizontal = look.form === 'bars' || look.form === 'stackedBars';
  return (
    <div className="flex h-full flex-col gap-2">
      {series.length > 1 ? <ChartLegend items={series} /> : null}
      <div className="min-h-0 flex-1">
        {look.form === 'line' ? (
          <LineChart {...common} series={series} />
        ) : (
          <BarChart {...common} series={series} layout={horizontal ? 'horizontal' : 'vertical'} categoryWidth={128} stacked={look.form === 'stackedBars'} />
        )}
      </div>
    </div>
  );
}
