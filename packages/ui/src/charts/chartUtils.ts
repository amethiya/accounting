import { useMediaQuery } from '../lib/useMediaQuery.js';

/**
 * Chart geometry is display-only. Never compute money from chart values; callers convert
 * decimal strings with `Number()` only to draw, and format labels from the original strings
 * where exactness matters (HANDOFF money rule).
 */

export type ChartColor = 'chart1' | 'chart2' | 'chart3' | 'chart4' | 'chart5' | 'chart6' | 'success' | 'danger' | 'primary';

export interface ChartSeries {
  key: string;
  label: string;
  color?: ChartColor | undefined;
}

export interface ChartBaseProps {
  /** Leave a series out of a row when it has no figure there (a month still to come): nothing is drawn, the table says –. */
  data: Record<string, string | number>[];
  categoryKey: string;
  series: ChartSeries[];
  /** Required: portals pass a `formatMoney`/`formatCount` based function so lakh/crore grouping applies. */
  valueFormatter: (value: number) => string;
  /** Shorter figures for the value axis (`₹12 L`); falls back to `valueFormatter`. */
  axisFormatter?: ((value: number) => string) | undefined;
  /** Counts: the value axis then shows no fractions. */
  wholeNumbers?: boolean | undefined;
  categoryFormatter?: ((category: string) => string) | undefined;
  /** Translated header of the category column in the hidden data table; falls back to `categoryKey`. */
  categoryLabel?: string | undefined;
  /** Translated header of the value column for single-value charts (donut); series charts use each series label. */
  valueLabel?: string | undefined;
  /** Names the chart for assistive tech; also the caption of the hidden data table. */
  ariaLabel: string;
  className?: string | undefined;
}

const COLOR_VARS: Record<ChartColor, string> = {
  chart1: 'var(--color-chart-1)',
  chart2: 'var(--color-chart-2)',
  chart3: 'var(--color-chart-3)',
  chart4: 'var(--color-chart-4)',
  chart5: 'var(--color-chart-5)',
  chart6: 'var(--color-chart-6)',
  success: 'var(--color-success)',
  danger: 'var(--color-danger)',
  primary: 'var(--color-primary)',
};

const DEFAULT_ORDER: ChartColor[] = ['chart1', 'chart2', 'chart3', 'chart4', 'chart5', 'chart6'];

/** The CSS colour for a series: its explicit token, else the chart palette in order. */
export function seriesColor(series: ChartSeries, index: number): string {
  return COLOR_VARS[series.color ?? DEFAULT_ORDER[index % DEFAULT_ORDER.length]!];
}

export function colorVar(color: ChartColor): string {
  return COLOR_VARS[color];
}

export const GRID_STROKE = 'var(--color-border)';
export const AXIS_TICK = { fill: 'var(--color-text-subtle)', fontSize: 11 } as const;

/** True under `prefers-reduced-motion: reduce`; charts then skip their draw animation (D4). */
export function useChartAnimation(): boolean {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  return !reduced;
}

export function toNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}


/** Shown where a row has no figure for a series. */
export const NO_FIGURE = '–';

export interface TooltipRow {
  name: string;
  value: number;
  color: string;
}
