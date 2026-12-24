import type { CaBalanceSheetResponse } from '@books/shared';
import type { ReactNode } from 'react';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Table, TableCell, TableColumn, TableHeader, TableRow, cn } from '../../shared/ui/index.js';

const INDENT = ['pl-4', 'pl-8', 'pl-11'] as const;
const LOOK = { row: '', heading: 'font-medium', section: 'font-semibold', total: 'font-semibold' } as const;

/** Particulars, note number, this year, last year: the one grid the statement and every note share. */
export function CaTable({ caption, columns, children }: { caption: string; columns: CaBalanceSheetResponse['columns']; children: ReactNode }) {
  const { t } = useAppTranslation('reports');
  return (
    <Table maxHeight="none" className="min-w-[36rem] table-fixed">
      <caption className="sr-only">{caption}</caption>
      <TableHeader>
        <tr>
          <TableColumn>{t('caFormat.col.particulars')}</TableColumn>
          <TableColumn className="w-20 text-center">
            {t('caFormat.col.note')}
          </TableColumn>
          {columns.map((c) => (
            <TableColumn key={c.key} align="right" className="w-36">
              {formatDate(c.asOf)}
            </TableColumn>
          ))}
        </tr>
      </TableHeader>
      {children}
    </Table>
  );
}

export interface CaRowProps {
  label: ReactNode;
  tone?: keyof typeof LOOK;
  depth?: number;
  note?: ReactNode;
  /** Null where the books cannot say. Left out on a heading, which then needs `columns`. */
  amounts?: readonly (string | null)[];
  columns?: number;
  id?: string;
}

export function CaRow({ label, tone = 'row', depth = 0, note, amounts, columns = 0, id }: CaRowProps) {
  return (
    <TableRow id={id} tone={tone === 'section' || tone === 'total' ? 'muted' : undefined} className={cn('scroll-mt-24', LOOK[tone])}>
      <TableCell rowHeader className={INDENT[Math.min(depth, 2)]}>
        {label}
      </TableCell>
      <TableCell className="text-center tabular-nums">
        {note}
      </TableCell>
      {amounts
        ? amounts.map((a, i) => (
            <TableCell key={i} kind="money">
              {a === null || Number(a) === 0 ? '—' : formatMoney(a)}
            </TableCell>
          ))
        : Array.from({ length: columns }, (_, i) => <TableCell key={i} />)}
    </TableRow>
  );
}
