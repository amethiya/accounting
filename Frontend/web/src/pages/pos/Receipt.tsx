import type { PosSaleDetail } from '@books/shared';

import { usePosTranslation } from '../../shared/i18n/index.js';
import { formatDateTime } from '../../shared/lib/dates.js';
import { compareMoney, formatMoney, formatQuantity, isPositiveMoney } from '../../shared/lib/money.js';
import { LotList, PrintSheet } from '../../shared/ui/index.js';

function Row({ label, amount, strong = false }: { label: string; amount: string; strong?: boolean }) {
  return (
    <p className={strong ? 'flex justify-between gap-4 text-md font-semibold text-text' : 'flex justify-between gap-4 text-sm text-text'}>
      <span>{label}</span>
      <span className="num">{formatMoney(amount)}</span>
    </p>
  );
}

const TOTALS = ['discount', 'taxable', 'cgst', 'sgst', 'igst', 'cess', 'roundOff'] as const;

/** The bill as the customer gets it, narrow enough for a receipt printer. */
export function Receipt({ sale: s }: { sale: PosSaleDetail }) {
  const { t } = usePosTranslation();
  return (
    <div className="mx-auto w-full max-w-sm">
      <PrintSheet>
        <div className="flex flex-col gap-3">
          <header className="flex flex-col items-center gap-1 text-center">
            <h2 className="text-lg font-semibold text-text">{s.shop.name}</h2>
            {s.shop.address ? <p className="text-sm text-text-muted">{s.shop.address}</p> : null}
            {s.shop.gstin ? <p className="text-sm text-text-muted">{`${t('pos:receipt.gstin')} ${s.shop.gstin}`}</p> : null}
            <p className="text-sm font-semibold text-text">{t(s.kind === 'sale' ? 'pos:receipt.invoice' : 'pos:receipt.creditNote')}</p>
          </header>
          <div className="border-y border-border py-2 text-sm text-text">
            <p className="flex justify-between gap-4">
              <span className="num">{s.number}</span>
              <span>{formatDateTime(s.at)}</span>
            </p>
            <p>{s.customer}</p>
            {s.customerGstin ? <p>{`${t('pos:receipt.gstin')} ${s.customerGstin}`}</p> : null}
            {s.original ? <p>{t('pos:sale.original', { number: s.original.number })}</p> : null}
          </div>
          <ul className="flex flex-col gap-2 text-sm text-text">
            {s.lines.map((l) => (
              <li key={l.id}>
                <p className="flex justify-between gap-4">
                  <span>{l.item.name}</span>
                  <span className="num">{formatMoney(l.total)}</span>
                </p>
                <p className="text-text-muted">
                  {`${formatQuantity(l.quantity)} ${l.unit} × ${formatMoney(l.rate)}`}
                  {l.hsnCode ? ` · ${t('pos:receipt.hsn', { code: l.hsnCode, rate: String(Number(l.taxRate)) })}` : null}
                </p>
                <LotList lots={l.lots} />
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-1 border-t border-border pt-2">
            {TOTALS.filter((k) => k === 'taxable' || compareMoney(s.totals[k], '0') !== 0).map((k) => (
              <Row key={k} label={t(`pos:receipt.${k}`)} amount={s.totals[k]} />
            ))}
            <Row strong label={t('pos:field.total')} amount={s.total} />
          </div>
          <div className="flex flex-col gap-1 border-t border-border pt-2">
            {s.tenders.map((p) => (
              <Row key={p.documentId} label={p.reference ? `${t(`pos:method.${p.method}`)} ${p.reference}` : t(`pos:method.${p.method}`)} amount={p.amount} />
            ))}
            {s.cashReceived && isPositiveMoney(s.change) ? (
              <>
                <Row label={t('pos:receipt.cashReceived')} amount={s.cashReceived} />
                <Row label={t('pos:receipt.change')} amount={s.change} />
              </>
            ) : null}
            {isPositiveMoney(s.onAccount) ? <Row label={t('pos:receipt.onAccount')} amount={s.onAccount} /> : null}
          </div>
          {s.receiptNote ? <p className="text-center text-sm text-text-muted">{s.receiptNote}</p> : null}
        </div>
      </PrintSheet>
    </div>
  );
}
