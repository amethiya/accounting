import type { ComponentPropsWithoutRef, ReactNode } from 'react';

import { TableCell } from './TableCell.js';
import { TableRow } from './TableRow.js';
import { Skeleton } from '../components/Skeleton.js';
import { cn } from '../lib/cn.js';

/** Holds the rows. A table with groups may have several. */
export function TableBody({ className, ...props }: ComponentPropsWithoutRef<'tbody'>) {
  return <tbody className={cn('text-text [&:last-child>tr:last-child>*]:border-b-0', className)} {...props} />;
}

/** One cell across the whole table, for "nothing here yet". */
export function TableMessageRow({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <tr>
      <TableCell colSpan={Math.max(columns, 1)}>{children}</TableCell>
    </tr>
  );
}

/** Grey placeholder rows while the rows load. */
export function TableLoadingRows({ columns, rows = 8 }: { columns: number; rows?: number }) {
  return Array.from({ length: rows }, (_, row) => (
    <TableRow key={row}>
      {Array.from({ length: Math.max(columns, 1) }, (__, column) => (
        <TableCell key={column}>
          <Skeleton className="h-4 w-full max-w-40" />
        </TableCell>
      ))}
    </TableRow>
  ));
}
