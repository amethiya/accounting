import type { BookImportAnalysis, ShopImportSummary } from '@books/shared';

import { htmlLang, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { formatMonth } from '../../../shared/lib/dates.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { compareMoney, formatMoney, subMoney, sumMoney } from '../../../shared/lib/money.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_TH, REPORT_THEAD, REPORT_WRAP } from '../../../shared/lib/reportTable.js';

type Heads = ShopImportSummary['months'][number]['sales'];
const taxOf = (h: Heads): string => sumMoney([h.igst, h.cgst, h.sgst, h.cess]);

/** What the sheet adds up to, sales beside purchases. */
export function DocumentTotals({ documents }: { documents: NonNullable<BookImportAnalysis['documents']> }) {
  const { t } = useBookImportTranslation();
  const rows = (['sales', 'purchases'] as const).filter((side) => documents[side].count > 0);
  if (rows.length === 0) return null;
  return (
    <div className={REPORT_WRAP}>
      <table className={REPORT_TABLE}>
        <caption className="sr-only">{t('bookImport:preview.title')}</caption>
        <thead className={REPORT_THEAD}>
          <tr>
            <th scope="col" className={`${REPORT_TH} text-left`}>{t('bookImport:preview.side')}</th>
            <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:preview.number')}</th>
            <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:preview.taxable')}</th>
            <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:preview.tax')}</th>
            <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:preview.total')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((side) => (
            <tr key={side} className="border-t border-border">
              <th scope="row" className="px-3 py-2 text-left font-medium text-text">{t(`bookImport:preview.${side}`)}</th>
              <td className={REPORT_NUM}>{formatCount(documents[side].count)}</td>
              <td className={REPORT_NUM}>{formatMoney(documents[side].taxable)}</td>
              <td className={REPORT_NUM}>{formatMoney(documents[side].tax)}</td>
              <td className={REPORT_NUM}>{formatMoney(documents[side].total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The shop's sales month by month, as they will reach the GST returns. */
export function ShopMonths({ shop }: { shop: ShopImportSummary }) {
  const { t, i18n } = useBookImportTranslation();
  if (shop.months.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-sm font-semibold text-text">{t('bookImport:shop.months')}</h4>
      <div className={REPORT_WRAP}>
        <table className={REPORT_TABLE}>
          <caption className="sr-only">{t('bookImport:shop.months')}</caption>
          <thead className={REPORT_THEAD}>
            <tr>
              <th scope="col" className={`${REPORT_TH} text-left`}>{t('bookImport:shop.month')}</th>
              <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:shop.sold')}</th>
              <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:shop.returned')}</th>
              <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:shop.taxable')}</th>
              <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:shop.tax')}</th>
              <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:shop.net')}</th>
            </tr>
          </thead>
          <tbody>
            {shop.months.map((m) => (
              <tr key={m.month} className="border-t border-border">
                <th scope="row" className="px-3 py-2 text-left font-medium text-text">{formatMonth(m.month, htmlLang(i18n.language))}</th>
                <td className={REPORT_NUM}>
                  {formatMoney(m.sales.taxable)}
                  <span className="block text-xs text-text-muted">{t('bookImport:shop.count', { count: m.invoices })}</span>
                </td>
                <td className={REPORT_NUM}>
                  {formatMoney(m.returned.taxable)}
                  <span className="block text-xs text-text-muted">{t('bookImport:shop.returns', { count: m.returns })}</span>
                </td>
                <td className={REPORT_NUM}>{formatMoney(subMoney(m.sales.taxable, m.returned.taxable))}</td>
                <td className={REPORT_NUM}>{formatMoney(subMoney(taxOf(m.sales), taxOf(m.returned)))}</td>
                <td className={REPORT_NUM}>{formatMoney(m.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {compareMoney(shop.tcs, '0.00') !== 0 ? <p className="text-sm text-text-muted">{t('bookImport:shop.tcs', { amount: formatMoney(shop.tcs) })}</p> : null}
    </div>
  );
}
