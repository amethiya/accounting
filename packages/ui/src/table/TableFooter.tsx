import type { ComponentPropsWithoutRef } from 'react';

import { useTableSizes } from './tableContext.js';
import { cn } from '../lib/cn.js';

/** The totals row or rows, which stay at the foot of the box while the rows scroll. Put plain `tr`s of `TableCell`s in it. */
export function TableFooter({ className, ...props }: ComponentPropsWithoutRef<'tfoot'>) {
  const sizes = useTableSizes();
  return (
    <tfoot
      className={cn(
        'sticky bottom-0 z-20 font-bold text-primary [&>tr>*]:bg-primary-subtle',
        '[&>tr:first-child>*]:border-t [&>tr:first-child>*]:border-t-primary-edge [&>tr:last-child>*]:border-b-0',
        sizes.row === 'h-9' ? '[&>tr]:h-9' : '[&>tr]:h-12',
        className,
      )}
      {...props}
    />
  );
}
