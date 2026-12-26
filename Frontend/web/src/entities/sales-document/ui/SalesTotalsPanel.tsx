import type { SalesTaxBreakupRow, SalesTcsView, SalesTotalsView } from '@books/shared';

import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, formatPercent } from '../../../shared/lib/money.js';
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';

export interface SalesTotalsPanelProps {
  totals: SalesTotalsView;
  /** Decides CGST + SGST or IGST. */
  regime: 'intra' | 'inter';
  /** `UTGST` is a label only; the figure is the SGST one (Q-SAL-03 A). */
  stateHalfLabel: 'SGST' | 'UTGST';
  breakup: readonly SalesTaxBreakupRow[];
  /** TCS collected on top of the bill; already inside the grand total. */
  tcs?: Pick<SalesTcsView, 'rate' | 'amount'> | null | undefined;
  /** `live` marks figures computed in the browser while typing; the saved document's figures replace them. */
  live?: boolean | undefined;
}

const isZero = (amount: string): boolean => !/[1-9]/.test(amount);

/**
 * The totals of a sales document (T-1311 D5): taxable, CGST and SGST (UTGST where it applies) or IGST, cess only when
 * non-zero, round-off, the grand total and a collapsible breakup by rate. Every amount is a decimal string, formatted
 * as a string (never parsed into a number).
 */
export function SalesTotalsPanel({ totals, regime, stateHalfLabel, breakup, tcs, live }: SalesTotalsPanelProps) {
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
        {tcs ? (
          <div className="contents" data-testid="total-tcs">
            <dt className="text-text-muted">{t('sales:totals.tcs', { rate: formatPercent(tcs.rate) })}</dt>
            <dd className="text-right tabular-nums">{formatMoney(tcs.amount)}</dd>
          </div>
        ) : null}
        <div className="contents" data-testid="total-grandTotal">
          <dt className="border-t border-border-strong pt-3 text-base font-semibold text-text">{t('sales:totals.grandTotal')}</dt>
          <dd className="border-t border-border-strong pt-3 text-right text-xl font-semibold tabular-nums text-text">{formatMoney(totals.grandTotal)}</dd>
        </div>
      </dl>
      {breakup.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer rounded-sm text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t('sales:totals.breakup')}</summary>
          <div className="mt-2 overflow-x-auto">
            <Table bare density="compact" maxHeight="none">
              <TableHeader>
                <tr>
                  <TableColumn>
                    {t('sales:totals.rate')}
                  </TableColumn>
                  <TableColumn align="right">
                    {t('sales:totals.taxable')}
                  </TableColumn>
                  {regime === 'inter' ? (
                    <TableColumn align="right">
                      {t('sales:totals.igst')}
                    </TableColumn>
                  ) : (
                    <>
                      <TableColumn align="right">
                        {t('sales:totals.cgst')}
                      </TableColumn>
                      <TableColumn align="right">
                        {t(stateHalfLabel === 'UTGST' ? 'sales:totals.utgst' : 'sales:totals.sgst')}
                      </TableColumn>
                    </>
                  )}
                  <TableColumn align="right">
                    {t('sales:totals.cess')}
                  </TableColumn>
                </tr>
              </TableHeader>
              <TableBody>
                {breakup.map((b) => (
                  <TableRow key={`${b.taxRate}-${b.cessRate}`}>
                    <TableCell className="tabular-nums">{formatPercent(b.taxRate)}</TableCell>
                    <TableCell kind="money">{formatMoney(b.taxable)}</TableCell>
                    {regime === 'inter' ? (
                      <TableCell kind="money">{formatMoney(b.igst)}</TableCell>
                    ) : (
                      <>
                        <TableCell kind="money">{formatMoney(b.cgst)}</TableCell>
                        <TableCell kind="money">{formatMoney(b.sgst)}</TableCell>
                      </>
                    )}
                    <TableCell kind="money">{formatMoney(b.cess)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </details>
      ) : null}
    </section>
  );
}
