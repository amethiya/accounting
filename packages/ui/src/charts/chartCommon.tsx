import type { ReactNode } from 'react';

import { NO_FIGURE, seriesColor, toNumber } from './chartUtils.js';
import type { ChartBaseProps, ChartSeries, TooltipRow } from './chartUtils.js';
import { cn } from '../lib/cn.js';

export function ChartTooltipBox({ title, rows, formatter }: { title?: string | undefined; rows: TooltipRow[]; formatter: (v: number) => string }) {
  return (
    <div className="min-w-32 rounded-md border border-border bg-surface-elevated px-3 py-2 text-xs shadow-md">
      {title ? <div className="mb-1 font-semibold text-text">{title}</div> : null}
      <ul className="flex flex-col gap-1">
        {rows.map((row) => (
          <li key={row.name} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-text-muted">
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: row.color }} />
              {row.name}
            </span>
            <span className="font-medium tabular-nums text-text">{formatter(row.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Names the colours of a chart with two or more series. `value` adds a figure beside a name (a donut's slices). */
export function ChartLegend({ items, className }: { items: (ChartSeries & { value?: string | undefined })[]; className?: string | undefined }) {
  return (
    <ul className={cn('flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted', className)}>
      {items.map((item, index) => (
        <li key={item.key} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: seriesColor(item, index) }} />
          <span>{item.label}</span>
          {item.value === undefined ? null : <span className="font-medium tabular-nums text-text">{item.value}</span>}
        </li>
      ))}
    </ul>
  );
}

/** The visually hidden data table every chart renders beside its drawing (D4). */
export function ChartDataTable({
  data,
  categoryKey,
  series,
  valueFormatter,
  categoryFormatter,
  categoryLabel,
  ariaLabel,
}: Pick<ChartBaseProps, 'data' | 'categoryKey' | 'series' | 'valueFormatter' | 'categoryFormatter' | 'categoryLabel' | 'ariaLabel'>) {
  return (
    // A hidden table keeps its full width and would make a phone page scroll sideways, so the box around it is hidden.
    <div className="sr-only">
      <table>
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">{categoryLabel ?? categoryKey}</th>
            {series.map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, i) => (
            <tr key={i}>
              <th scope="row">{categoryFormatter ? categoryFormatter(String(row[categoryKey])) : String(row[categoryKey])}</th>
              {series.map((s) => (
                <td key={s.key}>{row[s.key] === undefined ? NO_FIGURE : valueFormatter(toNumber(row[s.key]))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ChartFrame({
  ariaLabel,
  className,
  children,
  table,
}: {
  ariaLabel: string;
  className?: string | undefined;
  children: ReactNode;
  table: ReactNode;
}) {
  return (
    <div className={cn('h-full w-full', className)}>
      <div role="img" aria-label={ariaLabel} className="h-full w-full">
        {children}
      </div>
      {table}
    </div>
  );
}
