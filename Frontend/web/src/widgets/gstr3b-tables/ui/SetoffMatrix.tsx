import { GSTR3B_HEADS } from '@books/shared';
import type { Gstr3bView } from '@books/shared';

import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, isPositiveMoney, sumMoney } from '../../../shared/lib/money.js';
import { SectionCard, cn } from '../../../shared/ui/index.js';

type Head = (typeof GSTR3B_HEADS)[number];

/** The pairs section 49A allows (credit head -> liability head). CGST never pays SGST and the reverse; cess only pays cess. */
const ALLOWED: Record<Head, readonly Head[]> = {
  igst: ['igst', 'cgst', 'sgst'],
  cgst: ['cgst', 'igst'],
  sgst: ['sgst', 'igst'],
  cess: ['cess'],
};

const NAME: Record<Head, string> = { igst: 'IGST', cgst: 'CGST', sgst: 'SGST', cess: 'Cess' };

/**
 * The set-off grid of Table 6.1 (T-1914 D2): which credit paid which liability. A pair the law does not allow (CGST to SGST) is
 * not a cell at all, only a muted dash. The order is a suggestion; the user may change it on the portal.
 */
export function SetoffMatrix({ t61 }: { t61: Gstr3bView['t61'] }) {
  const { t } = useGstTranslation();
  const amount = (from: Head, to: Head): string => sumMoney(t61.utilisation.filter((u) => u.from === from && u.to === to).map((u) => u.amount));

  return (
    <SectionCard title={t('gst:gstr3b.setoff.title')} description={t('gst:gstr3b.setoff.description')}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[20rem] text-sm">
          <caption className="sr-only">{t('gst:gstr3b.setoff.caption')}</caption>
          <thead className="text-xs text-text-muted">
            <tr>
              <th scope="col" className="px-2 py-2 text-left font-medium">
                {t('gst:gstr3b.setoff.fromTo')}
              </th>
              {GSTR3B_HEADS.map((to) => (
                <th key={to} scope="col" className="px-2 py-2 text-right font-medium">
                  {NAME[to]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {GSTR3B_HEADS.map((from) => (
              <tr key={from}>
                <th scope="row" className="px-2 py-2 text-left font-medium text-text">
                  {NAME[from]}
                </th>
                {GSTR3B_HEADS.map((to) => {
                  if (!ALLOWED[from].includes(to)) {
                    return (
                      <td key={to} className="px-2 py-2 text-right text-text-muted" aria-label={t('gst:gstr3b.setoff.notAllowed', { from: NAME[from], to: NAME[to] })}>
                        <span aria-hidden="true">{'–'}</span>
                      </td>
                    );
                  }
                  const value = amount(from, to);
                  return (
                    <td key={to} className={cn('px-2 py-2 text-right tabular-nums', isPositiveMoney(value) ? 'font-medium text-text' : 'text-text-muted')}>
                      {formatMoney(value)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-text-muted">{t('gst:gstr3b.setoff.note')}</p>
    </SectionCard>
  );
}
