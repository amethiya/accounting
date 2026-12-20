import type { CashFlowResponse } from '@books/shared';
import { Link } from 'react-router-dom';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_TFOOT, REPORT_TH, REPORT_THEAD, REPORT_WRAP } from '../../../shared/lib/reportTable.js';
import { cn } from '../../../shared/ui/index.js';
import { statementAmount } from '../model/cashFlowModel.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** What "cash" means in this statement (T-1728 D4): each cash and bank ledger with its opening and closing balance; overdrafts count as negative cash. */
export function CashPanel({ cash, ledgerSearch }: { cash: CashFlowResponse['cash']; ledgerSearch: string }) {
  const { t } = useAppTranslation('reports');
  return (
    <section aria-labelledby="cf-cash" className="flex flex-col gap-2" data-testid="cash-flow-cash-panel">
      <h3 id="cf-cash" className="text-base font-semibold text-text">
        {t('cashFlow.cash.title')}
      </h3>
      <div className={REPORT_WRAP}>
        <table className={cn(REPORT_TABLE, 'min-w-[28rem]')}>
          <caption className="sr-only">{t('cashFlow.cash.title')}</caption>
          <thead className={REPORT_THEAD}>
            <tr>
              <th scope="col" className={cn(REPORT_TH, 'text-left')}>{t('cashFlow.cash.ledger')}</th>
              <th scope="col" className={cn(REPORT_TH, 'text-right')}>{t('cashFlow.cash.opening')}</th>
              <th scope="col" className={cn(REPORT_TH, 'text-right')}>{t('cashFlow.cash.closing')}</th>
            </tr>
          </thead>
          <tbody>
            {cash.ledgers.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-3 py-4 text-center text-text-muted">{t('cashFlow.cash.none')}</td>
              </tr>
            ) : null}
            {cash.ledgers.map((l) => {
              return (
                <tr key={l.ledgerId} className="border-t border-border bg-surface hover:bg-surface-muted">
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <Link to={`/accounting/ledgers/${l.ledgerId}${ledgerSearch}`} className={LINK_CLASS}>{l.name}</Link>
                  </th>
                  <td className={REPORT_NUM}>{statementAmount(l.opening)}</td>
                  <td className={REPORT_NUM}>{statementAmount(l.closing)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className={cn(REPORT_TFOOT, '[&_th]:bg-surface-muted')}>
            <tr>
              <th scope="row" className="px-3 py-2 text-left">{t('cashFlow.cash.total')}</th>
              <td className={REPORT_NUM}>{statementAmount(cash.opening)}</td>
              <td className={REPORT_NUM}>{statementAmount(cash.closing)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-xs text-text-muted">{t('cashFlow.cash.overdraftNote')}</p>
    </section>
  );
}
