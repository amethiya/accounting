import type { CaBalanceSheetResponse } from '@books/shared';
import type { ReactNode } from 'react';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_TH, REPORT_THEAD, REPORT_WRAP } from '../../shared/lib/reportTable.js';
import { cn } from '../../shared/ui/index.js';

const INDENT = ['pl-3', 'pl-7', 'pl-11'] as const;
const TONE = { row: '', heading: 'font-medium', section: 'bg-surface-muted font-semibold', total: 'border-t-2 border-t-primary bg-surface-muted font-semibold' } as const;

/** Particulars, note number, this year, last year: the one grid the statement and every note share. */
export function CaTable({ caption, columns, children }: { caption: string; columns: CaBalanceSheetResponse['columns']; children: ReactNode }) {
  const { t } = useAppTranslation('reports');
  return (
    <div className={REPORT_WRAP}>
      <table className={cn(REPORT_TABLE, 'min-w-[36rem] table-fixed')}>
        <caption className="sr-only">{caption}</caption>
        <thead className={REPORT_THEAD}>
          <tr>
            <th scope="col" className={cn(REPORT_TH, 'text-left')}>{t('caFormat.col.particulars')}</th>
            <th scope="col" className={cn(REPORT_TH, 'w-20 text-center')}>{t('caFormat.col.note')}</th>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn(REPORT_TH, 'w-36 text-right')}>{formatDate(c.asOf)}</th>
            ))}
          </tr>
        </thead>
        {children}
      </table>
    </div>
  );
}

export interface CaRowProps {
  label: ReactNode;
  tone?: keyof typeof TONE;
  depth?: number;
  note?: ReactNode;
  /** Null where the books cannot say. Left out on a heading, which then needs `columns`. */
  amounts?: readonly (string | null)[];
  columns?: number;
  id?: string;
}

export function CaRow({ label, tone = 'row', depth = 0, note, amounts, columns = 0, id }: CaRowProps) {
  return (
    <tr id={id} className={cn('scroll-mt-24 border-t border-border', TONE[tone])}>
      <th scope="row" className={cn('px-3 py-2 text-left font-[inherit]', INDENT[Math.min(depth, 2)])}>{label}</th>
      <td className="px-3 py-2 text-center tabular-nums">{note}</td>
      {amounts
        ? amounts.map((a, i) => (
            <td key={i} className={REPORT_NUM}>{a === null || Number(a) === 0 ? '—' : formatMoney(a)}</td>
          ))
        : Array.from({ length: columns }, (_, i) => <td key={i} />)}
    </tr>
  );
}
