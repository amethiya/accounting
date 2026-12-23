import type { ReactElement } from 'react';
import {
  Area,
  AreaChart as RAreaChart,
  Bar,
  BarChart as RBarChart,
  CartesianGrid,
  Line,
  LineChart as RLineChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { ChartDataTable, ChartFrame, ChartTooltipBox } from './chartCommon.js';
import { AXIS_TICK, GRID_STROKE, seriesColor, toNumber, useChartAnimation } from './chartUtils.js';
import type { ChartBaseProps } from './chartUtils.js';

export interface CartesianChartProps extends ChartBaseProps {
  /** Stack the series (bar and area). */
  stacked?: boolean | undefined;
}

export interface BarChartProps extends CartesianChartProps {
  /** `vertical` (default) draws columns; `horizontal` draws bars left to right. */
  layout?: 'vertical' | 'horizontal' | undefined;
  /** Room for the names beside horizontal bars, in px (default 96). */
  categoryWidth?: number | undefined;
}

type TooltipPayloadItem = { dataKey?: string | number; value?: unknown };

function renderTooltip(props: ChartBaseProps) {
  const { series, valueFormatter, categoryFormatter } = props;
  return (
    <RTooltip
      cursor={{ stroke: GRID_STROKE, fill: 'var(--color-surface-muted)', fillOpacity: 0.6 }}
      content={({ active, payload, label }) => {
        if (!active || !payload?.length) return null;
        const rows = (payload as TooltipPayloadItem[]).map((p) => {
          const index = series.findIndex((s) => s.key === p.dataKey);
          const s = series[index];
          return { name: s?.label ?? String(p.dataKey), value: toNumber(p.value), color: s ? seriesColor(s, index) : 'var(--color-chart-1)' };
        });
        const title = label == null ? undefined : categoryFormatter ? categoryFormatter(String(label)) : String(label);
        return <ChartTooltipBox title={title} rows={rows} formatter={valueFormatter} />;
      }}
    />
  );
}

function axes(props: ChartBaseProps & { categoryWidth?: number | undefined }, horizontal = false) {
  const category = (v: string | number) =>
    props.categoryFormatter ? props.categoryFormatter(String(v)) : String(v);
  const value = props.axisFormatter ?? props.valueFormatter;
  const whole = { allowDecimals: !props.wholeNumbers } as const;
  const lineProps = { tick: AXIS_TICK, tickLine: false } as const;
  return horizontal
    ? [
        <XAxis key="x" type="number" tickFormatter={value} {...whole} {...lineProps} axisLine={{ stroke: GRID_STROKE }} />,
        <YAxis key="y" type="category" dataKey={props.categoryKey} width={props.categoryWidth ?? 96} tickFormatter={category} {...lineProps} axisLine={false} />,
      ]
    : [
        <XAxis key="x" dataKey={props.categoryKey} tickFormatter={category} {...lineProps} axisLine={{ stroke: GRID_STROKE }} />,
        <YAxis key="y" width={props.wholeNumbers ? 40 : props.axisFormatter ? 72 : 96} tickFormatter={value} {...whole} {...lineProps} axisLine={false} />,
      ];
}

const STACK_ID = 'stack';

function stackProps(stacked: boolean | undefined) {
  return stacked ? { stackId: STACK_ID } : {};
}

function Frame(props: ChartBaseProps & { children: ReactElement }) {
  return (
    <ChartFrame ariaLabel={props.ariaLabel} className={props.className} table={<ChartDataTable {...props} />}>
      <ResponsiveContainer width="100%" height="100%">
        {props.children}
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function BarChart(props: BarChartProps) {
  const animate = useChartAnimation();
  const horizontal = props.layout === 'horizontal';
  return (
    <Frame {...props}>
      <RBarChart data={props.data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={horizontal} horizontal={!horizontal} />
        {axes(props, horizontal)}
        {renderTooltip(props)}
        {props.series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.label}
            fill={seriesColor(s, i)}
            {...stackProps(props.stacked)}
            radius={props.stacked ? 0 : horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0]}
            maxBarSize={36}
            isAnimationActive={animate}
          />
        ))}
      </RBarChart>
    </Frame>
  );
}

export function LineChart(props: CartesianChartProps) {
  const animate = useChartAnimation();
  return (
    <Frame {...props}>
      <RLineChart data={props.data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
        {axes(props)}
        {renderTooltip(props)}
        {props.series.map((s, i) => (
          <Line
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.label}
            stroke={seriesColor(s, i)}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: seriesColor(s, i), stroke: 'var(--color-surface)' }}
            isAnimationActive={animate}
          />
        ))}
      </RLineChart>
    </Frame>
  );
}

export function AreaChart(props: CartesianChartProps) {
  const animate = useChartAnimation();
  return (
    <Frame {...props}>
      <RAreaChart data={props.data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
        {axes(props)}
        {renderTooltip(props)}
        {props.series.map((s, i) => (
          <Area
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.label}
            stroke={seriesColor(s, i)}
            strokeWidth={2}
            fill={seriesColor(s, i)}
            fillOpacity={0.16}
            {...stackProps(props.stacked)}
            isAnimationActive={animate}
          />
        ))}
      </RAreaChart>
    </Frame>
  );
}
