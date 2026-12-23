import type { BookImportAnalysis, ShopImportSummary } from '@books/shared';

import { htmlLang, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { formatMonth } from '../../../shared/lib/dates.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { compareMoney, formatMoney, subMoney, sumMoney } from '../../../shared/lib/money.js';
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';

type Heads = ShopImportSummary['months'][number]['sales'];
const taxOf = (h: Heads): string => sumMoney([h.igst, h.cgst, h.sgst, h.cess]);

/** What the sheet adds up to, sales beside purchases. */
export function DocumentTotals({ documents }: { documents: NonNullable<BookImportAnalysis['documents']> }) {
  const { t } = useBookImportTranslation();
  const rows = (['sales', 'purchases'] as const).filter((side) => documents[side].count > 0);
  if (rows.length === 0) return null;
  return (
    <Table aria-label={t('bookImport:preview.title')}>
        <TableHeader>
          <tr>
            <TableColumn>{t('bookImport:preview.side')}</TableColumn>
            <TableColumn align="right">{t('bookImport:preview.number')}</TableColumn>
            <TableColumn align="right">{t('bookImport:preview.taxable')}</TableColumn>
            <TableColumn align="right">{t('bookImport:preview.tax')}</TableColumn>
            <TableColumn align="right">{t('bookImport:preview.total')}</TableColumn>
          </tr>
        </TableHeader>
        <TableBody>
          {rows.map((side) => (
            <TableRow key={side}>
              <TableCell rowHeader>{t(`bookImport:preview.${side}`)}</TableCell>
              <TableCell kind="money">{formatCount(documents[side].count)}</TableCell>
              <TableCell kind="money">{formatMoney(documents[side].taxable)}</TableCell>
              <TableCell kind="money">{formatMoney(documents[side].tax)}</TableCell>
              <TableCell kind="money">{formatMoney(documents[side].total)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
  );
}

/** The shop's sales month by month, as they will reach the GST returns. */
export function ShopMonths({ shop }: { shop: ShopImportSummary }) {
  const { t, i18n } = useBookImportTranslation();
  if (shop.months.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-sm font-semibold text-text">{t('bookImport:shop.months')}</h4>
      <Table aria-label={t('bookImport:shop.months')}>
          <TableHeader>
            <tr>
              <TableColumn>{t('bookImport:shop.month')}</TableColumn>
              <TableColumn align="right">{t('bookImport:shop.sold')}</TableColumn>
              <TableColumn align="right">{t('bookImport:shop.returned')}</TableColumn>
              <TableColumn align="right">{t('bookImport:shop.taxable')}</TableColumn>
              <TableColumn align="right">{t('bookImport:shop.tax')}</TableColumn>
              <TableColumn align="right">{t('bookImport:shop.net')}</TableColumn>
            </tr>
          </TableHeader>
          <TableBody>
            {shop.months.map((m) => (
              <TableRow key={m.month}>
                <TableCell rowHeader>{formatMonth(m.month, htmlLang(i18n.language))}</TableCell>
                <TableCell kind="money">
                  {formatMoney(m.sales.taxable)}
                  <span className="block text-xs text-text-muted">{t('bookImport:shop.count', { count: m.invoices })}</span>
                </TableCell>
                <TableCell kind="money">
                  {formatMoney(m.returned.taxable)}
                  <span className="block text-xs text-text-muted">{t('bookImport:shop.returns', { count: m.returns })}</span>
                </TableCell>
                <TableCell kind="money">{formatMoney(subMoney(m.sales.taxable, m.returned.taxable))}</TableCell>
                <TableCell kind="money">{formatMoney(subMoney(taxOf(m.sales), taxOf(m.returned)))}</TableCell>
                <TableCell kind="money">{formatMoney(m.net)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      {compareMoney(shop.tcs, '0.00') !== 0 ? <p className="text-sm text-text-muted">{t('bookImport:shop.tcs', { amount: formatMoney(shop.tcs) })}</p> : null}
    </div>
  );
}
