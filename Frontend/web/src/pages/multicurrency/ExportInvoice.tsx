import type { FxDocumentDetail } from '@books/shared';

import { fxMoney } from './fx-helpers.js';
import { useFxTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity, isPositiveMoney } from '../../shared/lib/money.js';
import { PlainTable, PrintSheet, col } from '../../shared/ui/index.js';

/** The invoice as the customer abroad gets it, in their currency, with the words GST asks an export invoice to carry. */
export function ExportInvoice({ doc: d }: { doc: FxDocumentDetail }) {
  const { t } = useFxTranslation();
  const facts: Array<[string, string | null]> = [
    [t('multicurrency:field.date'), formatDate(d.date)],
    [t('multicurrency:field.dueDate'), d.dueDate ? formatDate(d.dueDate) : null],
    [t('multicurrency:field.country'), d.country],
    [t('multicurrency:field.port'), d.portCode],
    [t('multicurrency:field.shippingBill'), d.shippingBillNumber],
    [t('multicurrency:field.shippingDate'), d.shippingBillDate ? formatDate(d.shippingBillDate) : null],
  ];
  return (
    <PrintSheet>
      <div className="flex flex-col gap-4 text-sm text-text">
        <header className="flex flex-wrap justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">{d.company.name}</h2>
            {d.company.gstin ? <p>{t('multicurrency:doc.gstin', { gstin: d.company.gstin })}</p> : null}
          </div>
          <div className="text-end">
            <p className="text-md font-semibold">{t('multicurrency:doc.exportInvoice')}</p>
            <p className="num">{d.number}</p>
          </div>
        </header>
        <div className="flex flex-wrap justify-between gap-4 border-y border-border py-3">
          <div>
            <p className="text-text-muted">{t('multicurrency:doc.billedTo')}</p>
            <p className="font-medium">{d.party.name}</p>
            {d.partyAddress ? <p>{d.partyAddress}</p> : null}
          </div>
          <dl className="grid grid-cols-2 gap-x-4">
            {facts.map(([label, value]) =>
              value ? (
                <div key={label} className="contents">
                  <dt className="text-text-muted">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
        </div>
        <PlainTable<FxDocumentDetail['lines'][number]>
          tableId="multicurrency.invoice"
          rows={d.lines}
          emptyTitle={t('multicurrency:form.items')}
          columns={[
            col('item', t('common:record.item'), (l) => (
              <span>
                {l.description ?? l.item}
                {l.hsnCode ? <span className="block text-text-muted">{t('multicurrency:doc.hsn', { code: l.hsnCode })}</span> : null}
              </span>
            ), { mobile: 'title' }),
            col('quantity', t('common:record.quantity'), (l) => `${formatQuantity(l.quantity)} ${l.unit}`, { kind: 'number' }),
            col('rate', t('multicurrency:field.price'), (l) => fxMoney(d.currency, l.rate), { kind: 'money' }),
            col('discount', t('multicurrency:field.discount'), (l) => (l.discountPercent ? `${l.discountPercent}%` : '—'), { kind: 'number' }),
            col('amount', t('multicurrency:field.amount'), (l) => fxMoney(d.currency, l.amount), { kind: 'money' }),
          ]}
        />
        <div className="flex flex-col items-end gap-1">
          {isPositiveMoney(d.foreignTax) ? <p className="num">{`${t('multicurrency:doc.igst')} ${fxMoney(d.currency, d.foreignTax)}`}</p> : null}
          <p className="num text-md font-semibold">{`${t('multicurrency:field.total')} ${fxMoney(d.currency, d.foreignTotal)}`}</p>
          <p className="text-text-muted">{t('multicurrency:doc.worth', { inr: formatMoney(d.inrTotal), rate: d.rate })}</p>
        </div>
        <p>{d.treatment === 'lut' ? t('multicurrency:doc.lutNote', { number: d.lutNumber ?? '' }) : t('multicurrency:doc.igstNote')}</p>
      </div>
    </PrintSheet>
  );
}
