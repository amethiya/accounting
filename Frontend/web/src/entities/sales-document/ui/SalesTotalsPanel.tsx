import type { SalesTaxBreakupRow, SalesTotalsView } from '@books/shared';

import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, formatPercent } from '../../../shared/lib/money.js';

export interface SalesTotalsPanelProps {
  totals: SalesTotalsView;
  /** Decides CGST + SGST or IGST. */
  regime: 'intra' | 'inter';
  /** `UTGST` is a label only; the figure is the SGST one (Q-SAL-03 A). */
  stateHalfLabel: 'SGST' | 'UTGST';
  breakup: readonly SalesTaxBreakupRow[];
  /** `live` marks figures computed in the browser while typing; the saved document's figures replace them. */
  live?: boolean | undefined;
}

const isZero = (amount: string): boolean => !/[1-9]/.test(amount);

/**
 * The totals of a sales document (T-1311 D5): taxable, CGST and SGST (UTGST where it applies) or IGST, cess only when
 * non-zero, round-off, the grand total and a collapsible breakup by rate. Every amount is a decimal string, formatted
 * as a string (never parsed into a number).
 */
export function SalesTotalsPanel({ totals, regime, stateHalfLabel, breakup, live }: SalesTotalsPanelProps) {
  const { t } = useSalesTranslation();
  const rows: Array<{ key: string; label: string; amount: string }> = [{ key: 'taxable', label: t('sales:totals.taxable'), amount: totals.taxableTotal }];
  if (regime === 'inter') {
    rows.push({ key: 'igst', label: t('sales:totals.igst'), amount: totals.igstTotal });
  } else {
    rows.push({ key: 'cgst', label: t('sales:totals.cgst'), amount: totals.cgstTotal });
    rows.push({ key: 'sgst', label: t(stateHalfLabel === 'UTGST' ? 'sales:totals.utgst' : 'sales:totals.sgst'), amount: totals.sgstTotal });
  }
  if (!isZero(totals.cessTotal)) rows.push({ key: 'cess', label: t('sales:totals.cess'), amount: totals.cessTotal });
  if (!isZero(totals.discountTotal)) rows.splice(0, 0, { key: 'discount', label: t('sales:totals.discount'), amount: totals.discountTotal });

  return (
    <section aria-label={t('sales:totals.title')} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 shadow-card" data-testid="sales-totals">
      <div className="flex items-center justify-between">
        <h2 className="text-md font-semibold text-text">{t('sales:totals.title')}</h2>
        {live ? <span className="text-xs text-text-subtle">{t('sales:totals.live')}</span> : null}
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-sm">
        {rows.map((r) => (
          <div key={r.key} className="contents" data-testid={`total-${r.key}`}>
            <dt className="text-text-muted">{r.label}</dt>
            <dd className="text-right tabular-nums">{formatMoney(r.amount)}</dd>
          </div>
        ))}
        <div className="contents" data-testid="total-roundOff">
          <dt className="text-text-muted">{t('sales:totals.roundOff')}</dt>
          <dd className="text-right tabular-nums">{formatMoney(totals.roundOff)}</dd>
        </div>
        <div className="contents" data-testid="total-grandTotal">
          <dt className="border-t border-border-strong pt-3 text-base font-semibold text-text">{t('sales:totals.grandTotal')}</dt>
          <dd className="border-t border-border-strong pt-3 text-right text-xl font-semibold tabular-nums text-text">{formatMoney(totals.grandTotal)}</dd>
        </div>
      </dl>
      {breakup.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer rounded-sm text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t('sales:totals.breakup')}</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="text-text-muted">
                <tr>
                  <th scope="col" className="py-1 pr-2 text-left font-medium">
                    {t('sales:totals.rate')}
                  </th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    {t('sales:totals.taxable')}
                  </th>
                  {regime === 'inter' ? (
                    <th scope="col" className="px-2 py-1 text-right font-medium">
                      {t('sales:totals.igst')}
                    </th>
                  ) : (
                    <>
                      <th scope="col" className="px-2 py-1 text-right font-medium">
                        {t('sales:totals.cgst')}
                      </th>
                      <th scope="col" className="px-2 py-1 text-right font-medium">
                        {t(stateHalfLabel === 'UTGST' ? 'sales:totals.utgst' : 'sales:totals.sgst')}
                      </th>
                    </>
                  )}
                  <th scope="col" className="py-1 pl-2 text-right font-medium">
                    {t('sales:totals.cess')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {breakup.map((b) => (
                  <tr key={`${b.taxRate}-${b.cessRate}`} className="border-t border-border">
                    <td className="py-1 pr-2 tabular-nums">{formatPercent(b.taxRate)}</td>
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
