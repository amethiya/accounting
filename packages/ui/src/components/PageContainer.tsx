import type { HTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';

/** Page content across the full width beside the sidebar, with a 24px section rhythm (design system section 4). */
export function PageContainer({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex w-full flex-col gap-6', className)} {...props} />;
}
