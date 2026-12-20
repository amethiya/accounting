import type { ReactNode } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip as RTooltip } from 'recharts';

import { ChartDataTable, ChartFrame, ChartTooltipBox } from './chartCommon.js';
import { colorVar, seriesColor, toNumber, useChartAnimation } from './chartUtils.js';
import type { ChartBaseProps, ChartColor } from './chartUtils.js';

export interface DonutChartProps extends Omit<ChartBaseProps, 'series'> {
  /** One value per slice, read from `valueKey`. Max 6 slices: the caller groups the rest. */
  valueKey: string;
  /** Optional token per slice, by category; the chart palette in order otherwise. */
  sliceColors?: Record<string, ChartColor> | undefined;
  /** Shown in the middle of the ring (a total, a label). */
  centerLabel?: ReactNode | undefined;
}

const MAX_SLICES = 6;

export function DonutChart({ data, categoryKey, valueKey, valueFormatter, categoryFormatter, categoryLabel, valueLabel, ariaLabel, className, sliceColors, centerLabel }: DonutChartProps) {
  const animate = useChartAnimation();
  const slices = data.slice(0, MAX_SLICES);
  const colorFor = (category: string, index: number) =>
    sliceColors?.[category] ? colorVar(sliceColors[category]!) : seriesColor({ key: category, label: category }, index);
  const label = (category: string) => (categoryFormatter ? categoryFormatter(category) : category);
  const table = (
    <ChartDataTable
      data={slices}
      categoryKey={categoryKey}
      series={[{ key: valueKey, label: valueLabel ?? valueKey }]}
      valueFormatter={valueFormatter}
      categoryFormatter={categoryFormatter}
      {...(categoryLabel !== undefined ? { categoryLabel } : {})}
      ariaLabel={ariaLabel}
    />
  );
  return (
    <ChartFrame ariaLabel={ariaLabel} className={className} table={table}>
      <div className="relative h-full w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <RTooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0]!;
                const category = String(p.name ?? '');
                const index = slices.findIndex((r) => String(r[categoryKey]) === category);
                return (
                  <ChartTooltipBox
                    rows={[{ name: label(category), value: toNumber(p.value), color: colorFor(category, Math.max(index, 0)) }]}
                    formatter={valueFormatter}
                  />
                );
              }}
            />
            <Pie
              data={slices.map((r) => ({ name: String(r[categoryKey]), value: toNumber(r[valueKey]) }))}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="90%"
              paddingAngle={slices.length > 1 ? 2 : 0}
              stroke="var(--color-surface)"
              isAnimationActive={animate}
            >
              {slices.map((r, i) => (
                <Cell key={String(r[categoryKey])} fill={colorFor(String(r[categoryKey]), i)} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        {centerLabel ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-center text-sm font-semibold text-text">
            {centerLabel}
          </div>
        ) : null}
      </div>
    </ChartFrame>
  );
}
