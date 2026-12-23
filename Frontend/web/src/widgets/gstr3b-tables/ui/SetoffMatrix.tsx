import { GSTR3B_HEADS } from '@books/shared';
import type { Gstr3bView } from '@books/shared';

import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, isPositiveMoney, sumMoney } from '../../../shared/lib/money.js';
import { cn, SectionCard, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';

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
      <Table bare maxHeight="none" className="min-w-[20rem]">
        <caption className="sr-only">{t('gst:gstr3b.setoff.caption')}</caption>
        <TableHeader>
          <tr>
            <TableColumn>
              {t('gst:gstr3b.setoff.fromTo')}
            </TableColumn>
            {GSTR3B_HEADS.map((to) => (
              <TableColumn key={to} align="right">
                {NAME[to]}
              </TableColumn>
            ))}
          </tr>
        </TableHeader>
        <TableBody>
          {GSTR3B_HEADS.map((from) => (
            <TableRow key={from}>
              <TableCell rowHeader className="font-medium">
                {NAME[from]}
              </TableCell>
              {GSTR3B_HEADS.map((to) => {
                if (!ALLOWED[from].includes(to)) {
                  return (
                    <TableCell
                      key={to}
                      align="right"
                      aria-label={t('gst:gstr3b.setoff.notAllowed', { from: NAME[from], to: NAME[to] })}
                      className="text-text-muted"
                    >
                      <span aria-hidden="true">{'–'}</span>
                    </TableCell>
                  );
                }
                const value = amount(from, to);
                return (
                  <TableCell key={to} kind="money" className={cn(isPositiveMoney(value) ? 'font-medium text-text' : 'text-text-muted')}>
                    {formatMoney(value)}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="mt-3 text-xs text-text-muted">{t('gst:gstr3b.setoff.note')}</p>
    </SectionCard>
  );
}
