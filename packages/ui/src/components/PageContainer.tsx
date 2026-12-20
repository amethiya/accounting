import type { HTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';

export type PageContainerWidth = 'wide' | 'default' | 'narrow';

const WIDTH_CLASSES: Record<PageContainerWidth, string> = {
  wide: 'max-w-[1600px]',
  default: 'max-w-[1152px]',
  narrow: 'max-w-3xl',
};

export interface PageContainerProps extends HTMLAttributes<HTMLDivElement> {
  width?: PageContainerWidth;
}

/** Centres page content at a chosen measure with a 24px section rhythm (design system section 4). */
export function PageContainer({ width = 'default', className, ...props }: PageContainerProps) {
  return (
    <div
      className={cn('mx-auto flex w-full flex-col gap-6', WIDTH_CLASSES[width], className)}
      {...props}
    />
  );
}
