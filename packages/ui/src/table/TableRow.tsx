import type { ComponentPropsWithoutRef } from 'react';

import { openOnKey } from './rowEvents.js';
import { useTableSizes } from './tableContext.js';
import { cn } from '../lib/cn.js';

const TONES = {
  muted: 'bg-surface-muted',
  primary: 'bg-primary-subtle',
  success: 'bg-success-subtle',
  warning: 'bg-warning-subtle',
  danger: 'bg-danger-subtle',
} as const;

export type TableRowTone = keyof typeof TONES;

export interface TableRowProps extends Omit<ComponentPropsWithoutRef<'tr'>, 'onClick'> {
  /** Makes the whole row clickable, with the keyboard too. */
  onOpen?: (() => void) | undefined;
  /** Leave undefined in a table whose rows cannot be ticked. */
  selected?: boolean | undefined;
  /** Colours the row in place of the stripe: `muted` for a heading or balance row, the others for a status. */
  tone?: TableRowTone | undefined;
}

/** One row. Every second one is tinted by itself. */
export function TableRow({ onOpen, selected, tone, className, ...props }: TableRowProps) {
  const sizes = useTableSizes();
  return (
    <tr
      {...(selected !== undefined ? { 'aria-selected': selected } : {})}
      {...(onOpen ? { tabIndex: 0, onClick: onOpen, onKeyDown: (event) => openOnKey(event, onOpen) } : {})}
      className={cn(
        sizes.row,
        selected ? TONES.primary : tone ? TONES[tone] : 'bg-surface even:bg-surface-muted hover:bg-primary-subtle',
        onOpen && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        className,
      )}
      {...props}
    />
  );
}
