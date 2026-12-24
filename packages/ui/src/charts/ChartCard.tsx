import type { ReactNode } from 'react';

import { Card } from '../components/Card.js';
import { EmptyState } from '../components/EmptyState.js';
import { Skeleton } from '../components/Skeleton.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface ChartCardProps {
  title: ReactNode;
  description?: ReactNode | undefined;
  actions?: ReactNode | undefined;
  /** Chart area height in px (default 280). */
  height?: number | undefined;
  loading?: boolean | undefined;
  /** Replaces the chart with an inline empty state. */
  empty?: boolean | undefined;
  className?: string | undefined;
  children?: ReactNode;
}

/** A card frame for any chart: header row (title, description, actions) and a fixed-height plot area. */
export function ChartCard({ title, description, actions, height = 280, loading, empty, className, children }: ChartCardProps) {
  const text = useUiText();
  return (
    <Card className={cn('p-4', className)}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-text">{title}</h3>
          {description ? <p className="text-sm text-text-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      <div style={{ height }}>
        {loading ? (
          <Skeleton className="h-full w-full" aria-label={text.skeleton.loading} />
        ) : empty ? (
          <div className="flex h-full items-center justify-center">
            <EmptyState variant="inline" title={text.chart.noData} />
          </div>
        ) : (
          children
        )}
      </div>
    </Card>
  );
}
