import { Skeleton } from './Skeleton.js';
import { cn } from '../lib/cn.js';
import { useLoadingFrame } from '../lib/pageFrame.js';
import { useUiText } from '../text/useUiText.js';

/*
 * Placeholders for parts of a page. Each draws the real frame (the card, the table with its head) at once and is grey
 * only inside it, so nothing appears, vanishes or moves when the data arrives. Inside a card, dialog or drawer the
 * frame is there already and only the grey lines are drawn.
 */

const FRAME = 'rounded-lg border border-border bg-surface shadow-sm';
const times = (count: number) => Array.from({ length: count }, (_, i) => i);

export interface TableSkeletonProps {
  rows?: number;
  columns?: number;
  className?: string;
}

/** A table with its head and grey rows. */
export function TableSkeleton({ rows = 8, columns = 5, className }: TableSkeletonProps) {
  const text = useUiText();
  const framed = useLoadingFrame();
  return (
    <div role="status" aria-label={text.skeleton.loading} className={cn('w-full overflow-hidden', !framed && 'rounded-xl border border-primary-edge bg-surface shadow-tinted', className)}>
      <div className="flex h-12 items-center gap-4 border-b border-border bg-primary-subtle px-4">
        {times(columns).map((i) => (
          <div key={i} className="flex-1">
            <Skeleton className="h-3 w-full max-w-24 bg-primary-edge" />
          </div>
        ))}
      </div>
      {times(rows).map((row) => (
        <div key={row} className="flex h-[3.25rem] items-center gap-4 border-b border-border px-4 last:border-b-0">
          {times(columns).map((i) => (
            <div key={i} className="flex-1">
              <Skeleton className="h-4 w-full max-w-40" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export interface CardSkeletonProps {
  /** Give it the height of what it stands for (`h-64`); lines that do not fit are cut off. */
  className?: string;
}

/** A card with a grey heading and grey lines. */
export function CardSkeleton({ className }: CardSkeletonProps) {
  const text = useUiText();
  const framed = useLoadingFrame();
  return (
    <div role="status" aria-label={text.skeleton.loading} className={cn('flex w-full flex-col gap-4 overflow-hidden', !framed && cn(FRAME, 'p-4'), className)}>
      <Skeleton className="h-5 w-40 max-w-full shrink-0" />
      {times(10).map((i) => (
        <Skeleton key={i} className={cn('h-4 shrink-0', i % 3 === 0 ? 'w-full' : i % 3 === 1 ? 'w-5/6' : 'w-2/3')} />
      ))}
    </div>
  );
}

export interface CardGridSkeletonProps {
  count?: number;
  className?: string;
}

/** The number cards at the top of a page (`StatCard`), before their figures are known. */
export function CardGridSkeleton({ count = 4, className }: CardGridSkeletonProps) {
  const text = useUiText();
  useLoadingFrame();
  return (
    <div role="status" aria-label={text.skeleton.loading} className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4', className)}>
      {times(count).map((i) => (
        <div key={i} className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-6 w-6 shrink-0" />
          </div>
          <Skeleton className="h-10 w-32 max-w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}

export interface PageSkeletonProps {
  /** `figures`: number cards over a table. */
  variant: 'list' | 'figures' | 'detail' | 'form';
  className?: string;
}

/** Everything under the page header, in the shape of the page it becomes (design system section 10). The header is never part of it. */
export function PageSkeleton({ variant, className }: PageSkeletonProps) {
  return (
    <div className={cn('flex w-full flex-col gap-6', className)}>
      {variant === 'figures' ? <CardGridSkeleton /> : null}
      {variant === 'list' ? (
        <div className="flex flex-col gap-4">
          <div aria-hidden="true" className="flex gap-3">
            <div className="h-10 w-72 max-w-full rounded-md border border-border bg-surface" />
            <div className="h-10 w-28 rounded-md border border-border bg-surface" />
          </div>
          <TableSkeleton />
        </div>
      ) : null}
      {variant === 'figures' ? <TableSkeleton /> : null}
      {variant === 'detail' ? (
        <>
          <CardSkeleton className="h-40" />
          <TableSkeleton rows={4} />
        </>
      ) : null}
      {variant === 'form' ? (
        <>
          <CardSkeleton className="h-56" />
          <CardSkeleton className="h-56" />
        </>
      ) : null}
    </div>
  );
}
