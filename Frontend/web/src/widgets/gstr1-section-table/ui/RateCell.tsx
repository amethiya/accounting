import type { Gstr1Item } from '@books/shared';

import type { GstT } from '../../../shared/i18n/index.js';
import { formatMoney, formatPercent } from '../../../shared/lib/money.js';
import { Popover, PopoverContent, PopoverTrigger } from '../../../shared/ui/index.js';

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
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">{t('gst:gstr1.rates.title')}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-text-muted">
                <th className="py-1 pr-3 text-left font-medium">{t('gst:gstr1.col.rate')}</th>
                <th className="px-2 py-1 text-right font-medium">{t('gst:gstr1.col.taxable')}</th>
                <th className="px-2 py-1 text-right font-medium">{t('gst:gstr1.col.igst')}</th>
                <th className="px-2 py-1 text-right font-medium">{t('gst:gstr1.col.cgst')}</th>
                <th className="px-2 py-1 text-right font-medium">{t('gst:gstr1.col.sgst')}</th>
                <th className="py-1 pl-2 text-right font-medium">{t('gst:gstr1.col.cess')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {items.map((i) => (
                <tr key={i.rate}>
                  <td className="py-1 pr-3">{formatPercent(i.rate)}</td>
                  <td className="px-2 py-1 text-right">{formatMoney(i.taxable)}</td>
                  <td className="px-2 py-1 text-right">{formatMoney(i.igst)}</td>
                  <td className="px-2 py-1 text-right">{formatMoney(i.cgst)}</td>
                  <td className="px-2 py-1 text-right">{formatMoney(i.sgst)}</td>
                  <td className="py-1 pl-2 text-right">{formatMoney(i.cess)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </PopoverContent>
    </Popover>
  );
}
