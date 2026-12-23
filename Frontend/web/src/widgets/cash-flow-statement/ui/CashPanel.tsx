import type { CashFlowResponse } from '@books/shared';
import { Link } from 'react-router-dom';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Table, TableBody, TableCell, TableColumn, TableFooter, TableHeader, TableRow } from '../../../shared/ui/index.js';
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
      <Table maxHeight="none" className="min-w-[28rem]">
        <caption className="sr-only">{t('cashFlow.cash.title')}</caption>
        <TableHeader>
          <tr>
            <TableColumn>{t('cashFlow.cash.ledger')}</TableColumn>
            <TableColumn align="right">{t('cashFlow.cash.opening')}</TableColumn>
            <TableColumn align="right">{t('cashFlow.cash.closing')}</TableColumn>
          </tr>
        </TableHeader>
        <TableBody>
          {cash.ledgers.length === 0 ? (
            <TableRow>
              <TableCell colSpan={3} className="text-center text-text-muted">{t('cashFlow.cash.none')}</TableCell>
            </TableRow>
          ) : null}
          {cash.ledgers.map((l) => {
            return (
              <tr key={l.ledgerId} className="bg-surface">
                <TableCell rowHeader>
                  <Link to={`/accounting/ledgers/${l.ledgerId}${ledgerSearch}`} className={LINK_CLASS}>{l.name}</Link>
                </TableCell>
                <TableCell kind="money">{statementAmount(l.opening)}</TableCell>
                <TableCell kind="money">{statementAmount(l.closing)}</TableCell>
              </tr>
            );
          })}
        </TableBody>
        <TableFooter>
          <tr>
            <TableCell rowHeader>{t('cashFlow.cash.total')}</TableCell>
            <TableCell kind="money">{statementAmount(cash.opening)}</TableCell>
            <TableCell kind="money">{statementAmount(cash.closing)}</TableCell>
          </tr>
        </TableFooter>
      </Table>
      <p className="text-xs text-text-muted">{t('cashFlow.cash.overdraftNote')}</p>
    </section>
  );
}
