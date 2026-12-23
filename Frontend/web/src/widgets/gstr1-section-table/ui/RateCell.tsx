import type { Gstr1Item } from '@books/shared';

import type { GstT } from '../../../shared/i18n/index.js';
import { formatMoney, formatPercent } from '../../../shared/lib/money.js';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '../../../shared/ui/index.js';

const LINK =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** The rate(s) of a document; with more than one, a button opens the per-rate taxable value and tax. */
export function RateCell({ items, t }: { items: Gstr1Item[]; t: GstT }) {
  const rates = items.map((i) => formatPercent(i.rate));
  if (items.length <= 1) return <span className="tabular-nums">{rates[0] ?? '-'}</span>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('gst:gstr1.rates.show', { count: items.length })}
          className={`${LINK} tabular-nums`}
        >
          {rates.join(', ')}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(32rem,calc(100vw-1rem))] p-3">
        <p className="mb-2 text-xs font-semibold text-text-muted">{t('gst:gstr1.rates.title')}</p>
        <Table bare density="compact" maxHeight="none">
          <TableHeader>
            <tr>
              <TableColumn>{t('gst:gstr1.col.rate')}</TableColumn>
              <TableColumn align="right">{t('gst:gstr1.col.taxable')}</TableColumn>
              <TableColumn align="right">{t('gst:gstr1.col.igst')}</TableColumn>
              <TableColumn align="right">{t('gst:gstr1.col.cgst')}</TableColumn>
              <TableColumn align="right">{t('gst:gstr1.col.sgst')}</TableColumn>
              <TableColumn align="right">{t('gst:gstr1.col.cess')}</TableColumn>
            </tr>
          </TableHeader>
          <TableBody className="tabular-nums">
            {items.map((i) => (
              <TableRow key={i.rate}>
                <TableCell>{formatPercent(i.rate)}</TableCell>
                <TableCell align="right">{formatMoney(i.taxable)}</TableCell>
                <TableCell align="right">{formatMoney(i.igst)}</TableCell>
                <TableCell align="right">{formatMoney(i.cgst)}</TableCell>
                <TableCell align="right">{formatMoney(i.sgst)}</TableCell>
                <TableCell align="right">{formatMoney(i.cess)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </PopoverContent>
    </Popover>
  );
}
