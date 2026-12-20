import type { ReactNode } from 'react';

import { cn } from '../lib/cn.js';

export interface DescriptionItem {
  label: string;
  value: ReactNode;
}

export interface DescriptionListProps {
  items: DescriptionItem[];
  className?: string;
}

/** Label/value pairs for detail views. Two columns from `md`, one column below. */
export function DescriptionList({ items, className }: DescriptionListProps) {
  return (
    <dl className={cn('grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2', className)}>
      {items.map((item, index) => (
        <div key={index} className="flex flex-col gap-1">
          <dt className="text-sm text-text-muted">{item.label}</dt>
          <dd className="text-sm text-text">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
