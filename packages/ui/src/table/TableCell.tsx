import type { ComponentPropsWithoutRef } from 'react';

import { cellLookClass } from './columnMeta.js';
import type { CellLook } from './columnMeta.js';
import { STICKY_LEFT, useTableSizes } from './tableContext.js';
import type { StickyColumn } from './tableContext.js';
import { cn } from '../lib/cn.js';

export interface TableCellProps extends Omit<ComponentPropsWithoutRef<'td'>, 'align'>, CellLook {
  /** This cell names its row (the ledger, the item), which screen readers announce with every figure. */
  rowHeader?: boolean | undefined;
  sticky?: StickyColumn | undefined;
}

/** One value. */
export function TableCell({ kind, align, rowHeader = false, sticky, className, ...props }: TableCellProps) {
  const sizes = useTableSizes();
  const Tag = rowHeader ? 'th' : 'td';
  return (
    <Tag
      scope={rowHeader ? 'row' : undefined}
      className={cn(
        'border-b border-border text-text',
        rowHeader && 'font-normal',
        sizes.padX,
        sizes.padY,
        cellLookClass({ kind, align }),
        sticky && cn(STICKY_LEFT[sticky], 'sticky z-10 bg-inherit'),
        className,
      )}
      {...props}
    />
  );
}
