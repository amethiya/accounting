import type { HTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';

/** A loading placeholder block. The pulse respects `prefers-reduced-motion` via Tailwind's `motion-reduce` variant. */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-md bg-surface-muted motion-reduce:animate-none',
        className,
      )}
      {...props}
    />
  );
}
