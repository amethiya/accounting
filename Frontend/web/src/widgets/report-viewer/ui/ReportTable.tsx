import type { ReactNode } from 'react';

import { ReportScroll } from '../../../shared/lib/ReportScroll.js';
import {
  REPORT_BALANCE_ROW,
  REPORT_NUM,
  REPORT_ROW,
  REPORT_TABLE,
  REPORT_TFOOT,
  REPORT_TH,
  REPORT_THEAD,
} from '../../../shared/lib/reportTable.js';
import { cn } from '../../../shared/ui/index.js';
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
}

const NUMERIC: readonly ReportColumnKind[] = ['money', 'signed_money', 'balance', 'quantity', 'count', 'percent'];

const ROW_SCOPE = 'row' as const;
const INDENT = ['pl-3', 'pl-6', 'pl-9', 'pl-12', 'pl-14', 'pl-16', 'pl-20'] as const;

function rowClass(kind: ReportRowKind): string {
  switch (kind) {
    case 'group':
      return cn(REPORT_BALANCE_ROW, 'text-text');
    case 'subtotal':
    case 'total':
      return cn(REPORT_ROW, 'bg-surface font-semibold');
    default:
      return cn(REPORT_ROW, 'bg-surface');
  }
}

/**
 * The shared table of report pages (T-1721 D4): a sticky header, row kinds (data, group, subtotal, total) with
 * indentation by depth, right-aligned tabular figures for numbers, Indian money grouping and DD-MM-YYYY dates.
 * It scrolls inside its own box (first column sticky), so a phone never gets a horizontal page scroll.
 */
export function ReportTable<T extends Record<string, unknown>>({ columns, rows, caption, rowClassName }: ReportTableProps<T>) {
  const body = rows.filter((r) => r.kind !== 'total');
  const totals = rows.filter((r) => r.kind === 'total');

  const cell = (row: ReportTableRow<T>, col: ReportTableColumn<T>, colIndex: number) => {
    const kind = col.kind ?? 'text';
    const numeric = col.align ? col.align === 'right' : NUMERIC.includes(kind);
    const content = col.render ? col.render(row) : formatReportCell(kind, row.data[col.key]);
    const first = colIndex === 0;
    const Tag = first ? 'th' : 'td';
    return (
      <Tag
        key={col.key}
        {...(first ? { scope: ROW_SCOPE } : {})}
        className={cn(
          numeric ? `${REPORT_NUM} whitespace-nowrap` : 'px-3 py-2 text-left',
          col.align === 'center' && 'text-center',
          first && 'sticky left-0 z-[1] bg-inherit text-left font-[inherit]',
          first && (INDENT[Math.min(row.depth ?? 0, 6)] ?? 'pl-3'),
          kind === 'date' && 'whitespace-nowrap',
        )}
      >
        {content}
      </Tag>
    );
  };

  return (
    <ReportScroll>
      <table className={cn(REPORT_TABLE)}>
        <caption className="sr-only">{caption}</caption>
        <thead className={REPORT_THEAD}>
          <tr>
            {columns.map((col, i) => {
              const numeric = col.align ? col.align === 'right' : NUMERIC.includes(col.kind ?? 'text');
              return (
                <th
                  key={col.key}
                  scope="col"
                  className={cn(REPORT_TH, numeric ? 'text-right' : 'text-left', col.align === 'center' && 'text-center', i === 0 && 'sticky left-0 z-[3] bg-surface-muted')}
                >
                  {col.renderHeader ? col.renderHeader() : col.header}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {body.map((row) => (
            <tr key={row.id} className={cn(rowClass(row.kind), rowClassName?.(row))}>
              {columns.map((col, i) => cell(row, col, i))}
            </tr>
          ))}
        </tbody>
        {totals.length > 0 ? (
          <tfoot className={cn(REPORT_TFOOT, '[&_th]:bg-surface-muted')}>
            {totals.map((row) => (
              <tr key={row.id}>{columns.map((col, i) => cell(row, col, i))}</tr>
            ))}
          </tfoot>
        ) : null}
      </table>
    </ReportScroll>
  );
}
