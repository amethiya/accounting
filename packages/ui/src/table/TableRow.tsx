import type { ComponentPropsWithoutRef } from 'react';

import { openOnKey } from './rowEvents.js';
import { useTableSizes } from './tableContext.js';
import { cn } from '../lib/cn.js';

export interface TableRowProps extends Omit<ComponentPropsWithoutRef<'tr'>, 'onClick'> {
  /** Makes the whole row clickable, with the keyboard too. */
  onOpen?: (() => void) | undefined;
  /** Leave undefined in a table whose rows cannot be ticked. */
  selected?: boolean | undefined;
}

/** One row. Every second one is tinted by itself. */
export function TableRow({ onOpen, selected, className, ...props }: TableRowProps) {
  const sizes = useTableSizes();
  return (
    <tr
      {...(selected !== undefined ? { 'aria-selected': selected } : {})}
      {...(onOpen ? { tabIndex: 0, onClick: onOpen, onKeyDown: (event) => openOnKey(event, onOpen) } : {})}
      className={cn(
        sizes.row,
        selected ? 'bg-primary-subtle' : 'bg-surface even:bg-background hover:bg-surface-muted',
        onOpen && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        className,
      )}
      {...props}
    />
  );
}
