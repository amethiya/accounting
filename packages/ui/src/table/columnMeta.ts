import type { RowData } from '@tanstack/react-table';

import { cn } from '../lib/cn.js';

export type ColumnKind = 'text' | 'money' | 'number' | 'date' | 'status';
export type ColumnAlign = 'left' | 'right';

// Lets callers write `meta: { kind, mobile, sortKey }` directly on a TanStack `ColumnDef<T>`.
declare module '@tanstack/react-table' {
  // Merging needs the same type-parameter names as upstream (TS2428); `__unusedTypeParams` references both.
  interface ColumnMeta<TData extends RowData, TValue> {
    align?: ColumnAlign;
    /** Where this column's value appears on the phone card. `wide` is a detail on a line of its own, for a drop-down or long text. */
    mobile?: 'title' | 'subtitle' | 'detail' | 'wide' | 'hidden';
    /** The key sent to `onSortChange`. Omit it and the column cannot be sorted. */
    sortKey?: string;
    /** What the column holds. `money` and `number` go to the right with even digits; those, `date` and `status` never wrap. */
    kind?: ColumnKind;
    /** Whether the Columns menu may hide it. Default true; the first column always stays. */
    hideable?: boolean;
    /** Name in the Columns menu and on the phone card when `header` is not plain text. */
    label?: string;
    /** Never set. */
    __unusedTypeParams?: readonly [TData, TValue];
  }
}

export interface CellLook {
  kind?: ColumnKind | undefined;
  /** Wins over what `kind` implies. */
  align?: ColumnAlign | undefined;
}

export function alignOf({ kind, align }: CellLook): ColumnAlign {
  return align ?? (kind === 'money' || kind === 'number' ? 'right' : 'left');
}

/** Alignment, even digits and wrapping of a body or totals cell. */
export function cellLookClass(look: CellLook): string {
  const right = alignOf(look) === 'right';
  return cn(right ? 'text-right tabular-nums' : 'text-left', look.kind && look.kind !== 'text' && 'whitespace-nowrap');
}
