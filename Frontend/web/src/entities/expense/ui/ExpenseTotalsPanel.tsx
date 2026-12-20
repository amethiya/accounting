import type { ExpensePaymentMode, PurchaseBreakupRow, PurchaseTotalsView } from '@books/shared';

import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, formatPercent } from '../../../shared/lib/money.js';

export interface ExpenseTotalsPanelProps {
  totals: PurchaseTotalsView;
  /** Decides CGST + SGST or IGST. */
  regime: 'intra' | 'inter';
  /** `UTGST` is a label only; the figure is the SGST one. */
  stateHalfLabel: 'SGST' | 'UTGST';
  breakup: readonly PurchaseBreakupRow[];
  /** "Total paid" for a paid expense, "Amount payable" on credit. */
  paymentMode: ExpensePaymentMode;
  /** `live` marks figures computed in the browser while typing; the saved expense's figures replace them. */
  live?: boolean | undefined;
}

const isZero = (amount: string): boolean => !/[1-9]/.test(amount);

/**
 * The totals of an expense (T-1511 D5): taxable, CGST and SGST (UTGST where it applies) or IGST, cess only when non-zero,
 * round-off, the total paid (or payable on credit), then the reverse-charge tax you pay yourself, the input tax credit and
 * the GST added to cost, and a collapsible breakup by rate. Every amount is a decimal string, formatted as a string
 * (never parsed into a number).
 */
export function ExpenseTotalsPanel({ totals, regime, stateHalfLabel, breakup, paymentMode, live }: ExpenseTotalsPanelProps) {
  const { t } = useExpensesTranslation();
  const half = t(stateHalfLabel === 'UTGST' ? 'expenses:totals.utgst' : 'expenses:totals.sgst');
  const rows: Array<{ key: string; label: string; amount: string }> = [
    {
      key: 'taxable',
      label: t('expenses:totals.taxable'),
      amount: totals.taxableTotal,
    },
  ];
  if (regime === 'inter') {
    rows.push({
      key: 'igst',
      label: t('expenses:totals.igst'),
      amount: totals.igstTotal,
    });
  } else {
    rows.push({
      key: 'cgst',
      label: t('expenses:totals.cgst'),
      amount: totals.cgstTotal,
    });
    rows.push({ key: 'sgst', label: half, amount: totals.sgstTotal });
  }
  if (!isZero(totals.cessTotal))
    rows.push({
      key: 'cess',
      label: t('expenses:totals.cess'),
      amount: totals.cessTotal,
    });
  const credit: Array<{ key: string; label: string; amount: string }> = [];
  if (!isZero(totals.rcmTaxTotal))
    credit.push({
      key: 'rcmTax',
      label: t('expenses:totals.rcmTax'),
      amount: totals.rcmTaxTotal,
    });
  credit.push({
    key: 'itc',
    label: t('expenses:totals.itc'),
    amount: totals.itcTotal,
  });
  credit.push({
    key: 'costTax',
    label: t('expenses:totals.costTax'),
    amount: totals.costTaxTotal,
  });

  return (
    <section aria-label={t('expenses:totals.title')} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 shadow-card" data-testid="expense-totals">
      <div className="flex items-center justify-between">
        <h2 className="text-md font-semibold text-text">{t('expenses:totals.title')}</h2>
        {live ? <span className="text-xs text-text-subtle">{t('expenses:totals.live')}</span> : null}
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
        {rows.map((r) => (
          <div key={r.key} className="contents" data-testid={`total-${r.key}`}>
            <dt className="text-text-muted">{r.label}</dt>
            <dd className="pl-6 text-right tabular-nums">{formatMoney(r.amount)}</dd>
          </div>
        ))}
        {isZero(totals.roundOff) ? null : (
          <div className="contents" data-testid="total-roundOff">
            <dt className="text-text-muted">{t('expenses:totals.roundOff')}</dt>
            <dd className="pl-6 text-right tabular-nums">{formatMoney(totals.roundOff)}</dd>
          </div>
        )}
        <div className="contents" data-testid="total-grandTotal">
          <dt className="border-t border-border-strong pt-3 text-base font-semibold text-text">
            {paymentMode === 'payable' ? t('expenses:totals.amountPayable') : t('expenses:totals.totalPaid')}
          </dt>
          <dd className="border-t border-border-strong pl-6 pt-3 text-right text-xl font-semibold tabular-nums text-text">{formatMoney(totals.grandTotal)}</dd>
        </div>
      </dl>
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 border-t border-border pt-3 text-sm" aria-label={t('expenses:totals.creditTitle')}>
        {credit.map((r) => (
          <div key={r.key} className="contents" data-testid={`total-${r.key}`}>
            <dt className="text-text-muted">{r.label}</dt>
            <dd className="text-right tabular-nums">{formatMoney(r.amount)}</dd>
          </div>
        ))}
      </dl>
      {breakup.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer rounded-sm text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t('expenses:totals.breakup')}
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="text-text-muted">
                <tr>
                  <th scope="col" className="py-1 pr-2 text-left font-medium">
                    {t('expenses:totals.rate')}
                  </th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    {t('expenses:totals.taxable')}
                  </th>
                  {regime === 'inter' ? (
                    <th scope="col" className="px-2 py-1 text-right font-medium">
                      {t('expenses:totals.igst')}
                    </th>
                  ) : (
                    <>
                      <th scope="col" className="px-2 py-1 text-right font-medium">
                        {t('expenses:totals.cgst')}
                      </th>
                      <th scope="col" className="px-2 py-1 text-right font-medium">
                        {half}
                      </th>
                    </>
                  )}
                  <th scope="col" className="py-1 pl-2 text-right font-medium">
                    {t('expenses:totals.cess')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {breakup.map((b) => (
                  <tr key={`${b.taxRate}-${b.cessRate}-${b.reverseCharge ? 'r' : 'n'}`} className="border-t border-border">
                    <td className="py-1 pr-2 tabular-nums">
                      {formatPercent(b.taxRate)}
                      {b.reverseCharge ? <span className="ml-1 text-text-muted">{t('expenses:totals.rcmShort')}</span> : null}
                    </td>
                    <td className="px-2 py-1 text-right tabular-nums">{formatMoney(b.taxable)}</td>
                    {regime === 'inter' ? (
                      <td className="px-2 py-1 text-right tabular-nums">{formatMoney(b.igst)}</td>
                    ) : (
                      <>
                        <td className="px-2 py-1 text-right tabular-nums">{formatMoney(b.cgst)}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{formatMoney(b.sgst)}</td>
                      </>
                    )}
                    <td className="py-1 pl-2 text-right tabular-nums">{formatMoney(b.cess)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </section>
  );
}
