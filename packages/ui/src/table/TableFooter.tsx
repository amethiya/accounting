import type { ComponentPropsWithoutRef } from 'react';

import { useTableSizes } from './tableContext.js';
import { cn } from '../lib/cn.js';

/** The totals row or rows, which stay at the foot of the box while the rows scroll. Put plain `tr`s of `TableCell`s in it. */
export function TableFooter({ className, ...props }: ComponentPropsWithoutRef<'tfoot'>) {
  const sizes = useTableSizes();
  return (
    <tfoot
      className={cn(
        'font-semibold text-text [&>tr>*]:sticky [&>tr>*]:bottom-0 [&>tr>*]:z-10 [&>tr>*]:bg-surface-muted',
        '[&>tr:first-child>*]:border-t-2 [&>tr:first-child>*]:border-t-primary [&>tr:last-child>*]:border-b-0',
        sizes.row === 'h-9' ? '[&>tr]:h-9' : '[&>tr]:h-11',
        className,
      )}
      {...props}
    />
  );
}
