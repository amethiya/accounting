import type { ColumnDef, ColumnMeta } from '@tanstack/react-table';
import type { ReactNode } from 'react';

/** One column: id, header text, what the cell shows, and how it is laid out. */
export function col<T>(id: string, header: string, cell: (row: T) => ReactNode, meta: ColumnMeta<T, unknown> = {}): ColumnDef<T, unknown> {
  return { id, header, cell: ({ row }) => cell(row.original), meta: { mobile: 'detail', label: header, ...meta } };
}
