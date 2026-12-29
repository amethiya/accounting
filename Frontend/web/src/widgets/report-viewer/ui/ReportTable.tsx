import type { ReactNode } from 'react';

import { cn, Table, TableBody, TableCell, TableColumn, TableFooter, TableHeader, TableRow } from '../../../shared/ui/index.js';
import type { TablePaginationConfig } from '../../../shared/ui/index.js';
import { formatReportCell } from '../model/formatCell.js';
import type { ReportBalanceValue, ReportColumnKind } from '../model/formatCell.js';

export type { ReportBalanceValue, ReportColumnKind };
export type ReportRowKind = 'data' | 'group' | 'subtotal' | 'total';

export interface ReportTableColumn<T> {
  key: string;
  header: string;
  /** Replaces the plain header text (a sort button, a hint). `header` still names the column for assistive tech and the column chooser. */
  renderHeader?: () => ReactNode;
  align?: 'left' | 'right' | 'center';
  kind?: ReportColumnKind;
  /** Custom cell (drill links and the like). Without it the value at `row.data[key]` is formatted by `kind`. */
  render?: (row: ReportTableRow<T>) => ReactNode;
}

export interface ReportTableRow<T> {
  id: string;
  kind: ReportRowKind;
  /** 0..6; indents the first column. */
  depth?: number;
  data: T;
}

export interface ReportTableProps<T> {
  columns: readonly ReportTableColumn<T>[];
  rows: readonly ReportTableRow<T>[];
  /** Accessible name of the table. */
  caption: string;
  /** Extra classes for one body row (a voided document is muted by the register pages). */
  rowClassName?: (row: ReportTableRow<T>) => string | undefined;
  pagination?: TablePaginationConfig | undefined;
}

const NUMERIC: readonly ReportColumnKind[] = ['money', 'signed_money', 'balance', 'quantity', 'count', 'percent'];

const INDENT = ['pl-4', 'pl-7', 'pl-9', 'pl-12', 'pl-14', 'pl-16', 'pl-20'] as const;

const ROW_LOOK: Partial<Record<ReportRowKind, string>> = { group: 'font-medium', subtotal: 'font-semibold', total: 'font-semibold' };

function sideOf({ align, kind = 'text' }: { align?: 'left' | 'right' | 'center'; kind?: ReportColumnKind }): 'left' | 'right' {
  return align === 'right' || (!align && NUMERIC.includes(kind)) ? 'right' : 'left';
}

/**
 * The shared table of report pages (T-1721 D4): a sticky header, row kinds (data, group, subtotal, total) with
 * indentation by depth, right-aligned tabular figures for numbers, Indian money grouping and DD-MM-YYYY dates.
 * It scrolls inside its own box (first column sticky), so a phone never gets a horizontal page scroll.
 */
export function ReportTable<T extends Record<string, unknown>>({ columns, rows, caption, rowClassName, pagination }: ReportTableProps<T>) {
  const body = rows.filter((r) => r.kind !== 'total');
  const totals = rows.filter((r) => r.kind === 'total');

  const cell = (row: ReportTableRow<T>, col: ReportTableColumn<T>, colIndex: number) => {
    const kind = col.kind ?? 'text';
    const content = col.render ? col.render(row) : formatReportCell(kind, row.data[col.key]);
    const first = colIndex === 0;
    return (
      <TableCell
        key={col.key}
        rowHeader={first}
        sticky={first ? 'first' : undefined}
        align={sideOf(col)}
        className={cn(
          kind !== 'text' && 'whitespace-nowrap',
          col.align === 'center' && 'text-center',
          first && (INDENT[Math.min(row.depth ?? 0, 6)] ?? 'pl-4'),
        )}
      >
        {content}
      </TableCell>
    );
  };

  return (
    <Table maxHeight="fit" pagination={pagination}>
      <caption className="sr-only">{caption}</caption>
      <TableHeader>
        <tr>
          {columns.map((col, i) => (
            <TableColumn key={col.key} align={sideOf(col)} sticky={i === 0 ? 'first' : undefined} className={cn(col.align === 'center' && 'text-center')}>
              {col.renderHeader ? col.renderHeader() : col.header}
            </TableColumn>
          ))}
        </tr>
      </TableHeader>
      <TableBody>
        {body.map((row) => (
          <TableRow key={row.id} tone={row.kind === 'group' ? 'muted' : undefined} className={cn(ROW_LOOK[row.kind], rowClassName?.(row))}>
            {columns.map((col, i) => cell(row, col, i))}
          </TableRow>
        ))}
      </TableBody>
      {totals.length > 0 ? (
        <TableFooter>
          {totals.map((row) => (
            <tr key={row.id}>{columns.map((col, i) => cell(row, col, i))}</tr>
          ))}
        </TableFooter>
      ) : null}
    </Table>
  );
}
