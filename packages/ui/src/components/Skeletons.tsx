import { Skeleton } from './Skeleton.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface TableSkeletonProps {
  rows?: number;
  columns?: number;
  className?: string;
}

/** Skeleton rows shaped like a data table, with a header band. */
export function TableSkeleton({ rows = 8, columns = 5, className }: TableSkeletonProps) {
  const text = useUiText();
  return (
    <div
      role="status"
      aria-label={text.skeleton.loading}
      className={cn('overflow-hidden rounded-lg border border-border bg-surface', className)}
    >
      <div className="flex gap-4 border-b border-border bg-surface-muted px-4 py-3">
        {Array.from({ length: columns }).map((_, i) => (
          <Skeleton key={i} className="h-3 flex-1 bg-border motion-reduce:animate-none" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4 border-b border-border px-4 py-3 last:border-b-0">
          {Array.from({ length: columns }).map((__, c) => (
            <Skeleton key={c} className="h-4 flex-1 motion-reduce:animate-none" />
          ))}
        </div>
      ))}
    </div>
  );
}

export interface CardGridSkeletonProps {
  count?: number;
  className?: string;
}

/** Skeleton KPI cards in the responsive grid a dashboard uses. */
export function CardGridSkeleton({ count = 4, className }: CardGridSkeletonProps) {
  const text = useUiText();
  return (
    <div
      role="status"
      aria-label={text.skeleton.loading}
      className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4', className)}
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
          <Skeleton className="h-4 w-1/2 motion-reduce:animate-none" />
          <Skeleton className="h-9 w-28 motion-reduce:animate-none" />
          <Skeleton className="h-3 w-3/4 motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}

export interface PageSkeletonProps {
  variant: 'list' | 'detail' | 'form';
  className?: string;
}

function HeaderSkeleton() {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-56 motion-reduce:animate-none" />
        <Skeleton className="h-4 w-80 max-w-full motion-reduce:animate-none" />
      </div>
      <Skeleton className="h-10 w-32 motion-reduce:animate-none" />
    </div>
  );
}

function SectionCardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5">
      <Skeleton className="h-5 w-40 motion-reduce:animate-none" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full motion-reduce:animate-none" />
      ))}
    </div>
  );
}

/** A whole-page placeholder that looks like the page it becomes (design system section 10). */
export function PageSkeleton({ variant, className }: PageSkeletonProps) {
  const text = useUiText();
  return (
    <div
      role="status"
      aria-label={text.skeleton.loading}
      className={cn('flex w-full flex-col gap-6', className)}
    >
      <HeaderSkeleton />
      {variant === 'list' ? (
        <>
          <div className="flex gap-3">
            <Skeleton className="h-10 w-72 max-w-full motion-reduce:animate-none" />
            <Skeleton className="h-10 w-28 motion-reduce:animate-none" />
          </div>
          <TableSkeleton />
        </>
      ) : null}
      {variant === 'detail' ? (
        <>
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
            <Skeleton className="h-6 w-48 motion-reduce:animate-none" />
            <Skeleton className="h-9 w-40 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-2/3 motion-reduce:animate-none" />
          </div>
          <SectionCardSkeleton lines={4} />
          <SectionCardSkeleton lines={2} />
        </>
      ) : null}
      {variant === 'form' ? (
        <>
          <SectionCardSkeleton lines={3} />
          <SectionCardSkeleton lines={3} />
          <SectionCardSkeleton lines={2} />
        </>
      ) : null}
    </div>
  );
}
