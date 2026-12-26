import { View } from 'react-native';

import { isBill, partyOf } from './kinds';
import type { Detail } from './kinds';
import { useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { compareMoney, formatMoney, formatQuantity } from '../../shared/lib/money';
import { Card, Row, Txt } from '../../shared/ui';

const nonZero = (amount: string) => compareMoney(amount, '0') !== 0;

/** Who, when, the items and the totals, as the server worked them out. */
export function DocumentBody({ document }: { document: Detail }) {
  const { t } = useT();
  const { totals } = document;
  const taxes = [
    ['CGST', totals.cgstTotal],
    [document.stateHalfLabel, totals.sgstTotal],
    ['IGST', totals.igstTotal],
    ['Cess', totals.cessTotal],
  ] as const;
  return (
    <>
      <Card>
        <Row label={t(isBill(document) ? 'bills.supplier' : 'bills.customer')} value={partyOf(document)} />
        <Row label={t('bills.date')} value={formatDate(document.date)} />
        <Row label={t('bills.dueDate')} value={document.dueDate ? formatDate(document.dueDate) : t('bills.noDue')} />
        {isBill(document) && document.supplierBillNumber ? <Row label={t('bills.supplierBill')} value={document.supplierBillNumber} /> : null}
      </Card>
      <Card>
        <Txt as="heading">{t('bills.items')}</Txt>
        {document.lines.map((line, i) => (
          <View key={line.id} style={{ paddingTop: i > 0 ? 8 : 0 }}>
            <Row label={line.item.name} value={formatMoney(line.lineTotal)} />
            {line.quantity && line.rate ? (
              <Txt as="small" color="textMuted">{t('bills.quantityRate', { quantity: formatQuantity(line.quantity), unit: line.item.unit, rate: formatMoney(line.rate) })}</Txt>
            ) : null}
          </View>
        ))}
      </Card>
      <Card>
        {nonZero(totals.discountTotal) ? <Row label={t('bills.discount')} value={formatMoney(totals.discountTotal)} /> : null}
        <Row label={t('bills.taxable')} value={formatMoney(totals.taxableTotal)} />
        {taxes.filter(([, amount]) => nonZero(amount)).map(([label, amount]) => (
          <Row key={label} label={label} value={formatMoney(amount)} />
        ))}
        {nonZero(totals.roundOff) ? <Row label={t('bills.roundOff')} value={formatMoney(totals.roundOff)} /> : null}
        {!isBill(document) && document.tcs ? <Row label={t('bills.tcs')} value={formatMoney(document.tcs.amount)} /> : null}
        <Row label={t('bills.total')} value={formatMoney(totals.grandTotal)} strong />
      </Card>
    </>
  );
}
