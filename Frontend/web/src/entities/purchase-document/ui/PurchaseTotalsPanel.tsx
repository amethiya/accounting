import type { PurchaseBreakupRow, PurchaseTotalsView } from '@books/shared';
import { TriangleAlert } from 'lucide-react';

import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, formatPercent } from '../../../shared/lib/money.js';

export interface PurchaseTotalsPanelProps {
  totals: PurchaseTotalsView;
  /** Decides CGST + SGST or IGST. */
  regime: 'intra' | 'inter';
  /** `UTGST` is a label only; the figure is the SGST one. */
  stateHalfLabel: 'SGST' | 'UTGST';
  breakup: readonly PurchaseBreakupRow[];
  /** `live` marks figures computed in the browser while typing; the saved document's figures replace them. */
  live?: boolean | undefined;
  /** The total on the supplier's bill when it differs from the computed one (T-1411 D5): both figures are shown. */
  mismatch?: { expected: string; computed: string } | null | undefined;
  /** `debit`: a debit note's wording (tax and credit REVERSED, amount RECOVERABLE from the supplier; T-1414 D2). */
  wording?: 'debit' | undefined;
}

const isZero = (amount: string): boolean => !/[1-9]/.test(amount);

/**
 * The totals of a purchase bill (T-1411 D5): taxable, CGST and SGST (UTGST where it applies) or IGST, cess only when
 * non-zero, the reverse-charge tax you pay yourself, the input tax credit, the tax added to cost, round-off, the
 * amount payable to the supplier and a collapsible breakup by rate. Every amount is a decimal string, formatted as a
 * string (never parsed into a number).
 */
export function PurchaseTotalsPanel({ totals, regime, stateHalfLabel, breakup, live, mismatch, wording }: PurchaseTotalsPanelProps) {
  const { t } = usePurchaseTranslation();
  const debit = wording === 'debit';
  const rows: Array<{ key: string; label: string; amount: string }> = [{ key: 'taxable', label: t('purchase:totals.taxable'), amount: totals.taxableTotal }];
  if (regime === 'inter') {
    rows.push({ key: 'igst', label: t('purchase:totals.igst'), amount: totals.igstTotal });
  } else {
    rows.push({ key: 'cgst', label: t('purchase:totals.cgst'), amount: totals.cgstTotal });
    rows.push({ key: 'sgst', label: t(stateHalfLabel === 'UTGST' ? 'purchase:totals.utgst' : 'purchase:totals.sgst'), amount: totals.sgstTotal });
  }
  if (!isZero(totals.cessTotal)) rows.push({ key: 'cess', label: t('purchase:totals.cess'), amount: totals.cessTotal });
  if (!isZero(totals.discountTotal)) rows.splice(0, 0, { key: 'discount', label: t('purchase:totals.discount'), amount: totals.discountTotal });
  const credit: Array<{ key: string; label: string; amount: string }> = [];
  if (!isZero(totals.rcmTaxTotal)) credit.push({ key: 'rcmTax', label: debit ? t('purchase:debitNote.totals.rcmTax') : t('purchase:totals.rcmTax'), amount: totals.rcmTaxTotal });
  credit.push({ key: 'itc', label: debit ? t('purchase:debitNote.totals.itc') : t('purchase:totals.itc'), amount: totals.itcTotal });
  credit.push({ key: 'costTax', label: debit ? t('purchase:debitNote.totals.costTax') : t('purchase:totals.costTax'), amount: totals.costTaxTotal });

  return (
    <section aria-label={t('purchase:totals.title')} className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4" data-testid="purchase-totals">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-text">{t('purchase:totals.title')}</h2>
        {live ? <span className="text-xs text-text-subtle">{t('purchase:totals.live')}</span> : null}
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
        {rows.map((r) => (
          <div key={r.key} className="contents" data-testid={`total-${r.key}`}>
            <dt className="text-text-muted">{r.label}</dt>
            <dd className="text-right tabular-nums">{formatMoney(r.amount)}</dd>
          </div>
        ))}
        <div className="contents" data-testid="total-roundOff">
          <dt className="text-text-muted">{t('purchase:totals.roundOff')}</dt>
          <dd className="text-right tabular-nums">{formatMoney(totals.roundOff)}</dd>
        </div>
        <div className="contents" data-testid="total-grandTotal">
          <dt className="border-t border-border pt-2 text-base font-semibold text-text">{debit ? t('purchase:debitNote.totals.grandTotal') : t('purchase:totals.grandTotal')}</dt>
          <dd className="border-t border-border pt-2 text-right text-base font-semibold tabular-nums text-text">{formatMoney(totals.grandTotal)}</dd>
        </div>
      </dl>
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 border-t border-border pt-2 text-sm" aria-label={t('purchase:totals.creditTitle')}>
        {credit.map((r) => (
          <div key={r.key} className="contents" data-testid={`total-${r.key}`}>
            <dt className="text-text-muted">{r.label}</dt>
            <dd className="text-right tabular-nums">{formatMoney(r.amount)}</dd>
          </div>
        ))}
      </dl>
      {mismatch ? (
        <p className="flex items-start gap-1 text-xs text-warning" role="status" data-testid="total-mismatch">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {t('purchase:totals.mismatch', { expected: formatMoney(mismatch.expected), computed: formatMoney(mismatch.computed) })}
        </p>
      ) : null}
      {breakup.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer rounded-sm text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t('purchase:totals.breakup')}</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="text-text-muted">
                <tr>
                  <th scope="col" className="py-1 pr-2 text-left font-medium">
                    {t('purchase:totals.rate')}
                  </th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    {t('purchase:totals.taxable')}
                  </th>
                  {regime === 'inter' ? (
                    <th scope="col" className="px-2 py-1 text-right font-medium">
                      {t('purchase:totals.igst')}
                    </th>
                  ) : (
                    <>
                      <th scope="col" className="px-2 py-1 text-right font-medium">
                        {t('purchase:totals.cgst')}
                      </th>
                      <th scope="col" className="px-2 py-1 text-right font-medium">
                        {t(stateHalfLabel === 'UTGST' ? 'purchase:totals.utgst' : 'purchase:totals.sgst')}
                      </th>
                    </>
                  )}
                  <th scope="col" className="py-1 pl-2 text-right font-medium">
                    {t('purchase:totals.cess')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {breakup.map((b) => (
                  <tr key={`${b.taxRate}-${b.cessRate}-${b.reverseCharge ? 'r' : 'n'}`} className="border-t border-border">
                    <td className="py-1 pr-2 tabular-nums">
                      {formatPercent(b.taxRate)}
                      {b.reverseCharge ? <span className="ml-1 text-text-muted">{t('purchase:totals.rcmShort')}</span> : null}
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
