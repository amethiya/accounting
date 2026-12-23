import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react';
import type { ComponentPropsWithoutRef } from 'react';

import { alignOf } from './columnMeta.js';
import type { CellLook } from './columnMeta.js';
import { nextSort } from './sorting.js';
import type { SortState } from './sorting.js';
import { STICKY_LEFT, useTableSizes } from './tableContext.js';
import type { StickyColumn } from './tableContext.js';
import { cn } from '../lib/cn.js';

export interface TableColumnProps extends Omit<ComponentPropsWithoutRef<'th'>, 'align'>, CellLook {
  /** Set it to make the title a sort button. */
  sortKey?: string | undefined;
  sort?: SortState | null | undefined;
  onSortChange?: ((sort: SortState | null) => void) | undefined;
  sticky?: StickyColumn | undefined;
}

const ARIA_SORT = { asc: 'ascending', desc: 'descending', none: 'none' } as const;

/** One column's title. */
export function TableColumn({ kind, align, sortKey, sort, onSortChange, sticky, className, children, ...props }: TableColumnProps) {
  const sizes = useTableSizes();
  const side = alignOf({ kind, align });
  const direction = sort && sort.key === sortKey ? sort.dir : null;
  const sortable = sortKey !== undefined && onSortChange !== undefined;
  const SortIcon = direction === 'asc' ? ChevronUp : direction === 'desc' ? ChevronDown : ChevronsUpDown;

  return (
    <th
      scope="col"
      aria-sort={sortable ? ARIA_SORT[direction ?? 'none'] : undefined}
      className={cn(
        'sticky top-0 whitespace-nowrap bg-header text-sm font-semibold text-header-foreground',
        sizes.head,
        sizes.padX,
        side === 'right' ? 'text-right' : 'text-left',
        sticky ? cn(STICKY_LEFT[sticky], 'z-30') : 'z-20',
        className,
      )}
      {...props}
    >
      {sortable ? (
        <button
          type="button"
          onClick={() => onSortChange(nextSort(sort, sortKey))}
          className={cn(
            'inline-flex items-center gap-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-header-foreground',
            side === 'right' && 'flex-row-reverse',
          )}
        >
          {children}
          <SortIcon aria-hidden="true" className={cn('h-3.5 w-3.5', !direction && 'opacity-70')} />
        </button>
      ) : (
        children
      )}
    </th>
  );
}
