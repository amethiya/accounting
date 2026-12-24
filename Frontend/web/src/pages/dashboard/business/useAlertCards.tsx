import type { BusinessAlertsView } from '@books/shared';
import { CalendarClock, HandCoins, Landmark, PackageMinus, Scale, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';

import { AlertCard } from './AlertsRow.js';
import { outstandingLink } from './drillDown.js';
import { useBusinessAlerts } from '../../../entities/dashboard/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import type { NavLeafId } from '../homeModel.js';

const fmtCount = (n: number) => new Intl.NumberFormat('en-IN').format(n);

export interface AlertCardsResult {
  /** The server-driven cards; empty while loading, on error, or when the server withheld every section. */
  cards: ReactNode[];
  isLoading: boolean;
  isError: boolean;
  retry: () => void;
}

/**
 * The server-driven part of Needs attention (T-2712 D3): overdue receivables and payables, due this week, low stock,
 * unreconciled bank lines and unassigned statement lines, all from ONE `GET /dashboard/business/alerts`. A section the server
 * returned as `null` produces no card. A link is added only when the viewer can open its target.
 */
export function useAlertCards(visibleLeaves: ReadonlySet<NavLeafId>): AlertCardsResult {
  const { t } = useAppTranslation('dashboard');
  const query = useBusinessAlerts();
  const canReports = usePermission('reports.view');
  const canSales = usePermission('sales.view');
  const canPurchase = usePermission('purchase.view');
  const canBanking = usePermission('banking.view');
  const alerts: BusinessAlertsView | undefined = query.data;
  const result = {
    isLoading: query.isLoading,
    isError: query.isError,
    retry: () => void query.refetch(),
  };
  if (!alerts) return { cards: [], ...result };

  const receivablesTo = canReports && canSales ? outstandingLink('receivables') : null;
  const payablesTo = canReports && canPurchase ? outstandingLink('payables') : null;
  const cards: ReactNode[] = [];

  if (alerts.overdueReceivables) {
    const a = alerts.overdueReceivables;
    cards.push(
      <AlertCard
        key="overdueReceivables"
        label={t('attention.overdueReceivables.label')}
        icon={HandCoins}
        count={a.count}
        value={<span className="text-danger">{formatMoney(a.amount)}</span>}
        hint={t('attention.overdueReceivables.hint', { count: a.count })}
        to={receivablesTo}
      />,
    );
  }
  if (alerts.overduePayables) {
    const a = alerts.overduePayables;
    cards.push(
      <AlertCard
        key="overduePayables"
        label={t('attention.overduePayables.label')}
        icon={Wallet}
        count={a.count}
        value={<span className="text-danger">{formatMoney(a.amount)}</span>}
        hint={t('attention.overduePayables.hint', { count: a.count })}
        to={payablesTo}
      />,
    );
  }
  if (alerts.dueThisWeek && (alerts.dueThisWeek.receivable || alerts.dueThisWeek.payable)) {
    const { receivable, payable } = alerts.dueThisWeek;
    const total = (receivable?.count ?? 0) + (payable?.count ?? 0);
    const parts = [
      receivable
        ? t('attention.dueThisWeek.receivable', {
            amount: formatMoney(receivable.amount),
            count: receivable.count,
          })
        : null,
      payable
        ? t('attention.dueThisWeek.payable', {
            amount: formatMoney(payable.amount),
            count: payable.count,
          })
        : null,
    ].filter((p) => p !== null);
    cards.push(
      <AlertCard
        key="dueThisWeek"
        label={t('attention.dueThisWeek.label')}
        icon={CalendarClock}
        count={total}
        value={fmtCount(total)}
        hint={parts.join(' · ')}
        to={receivable && receivablesTo ? receivablesTo : payablesTo}
      />,
    );
  }
  if (alerts.lowStock) {
    cards.push(
      <AlertCard
        key="lowStock"
        label={t('attention.lowStock.label')}
        icon={PackageMinus}
        count={alerts.lowStock.count}
        value={fmtCount(alerts.lowStock.count)}
        hint={t('attention.lowStock.hint')}
        to={visibleLeaves.has('stock') ? '/inventory/stock?low=1' : null}
      />,
    );
  }
  if (alerts.unassignedStatementLines) {
    cards.push(
      <AlertCard
        key="statementLines"
        label={t('attention.statementLines.label')}
        icon={Landmark}
        count={alerts.unassignedStatementLines.count}
        value={fmtCount(alerts.unassignedStatementLines.count)}
        hint={t('attention.statementLines.hint')}
        to={visibleLeaves.has('bankStatements') ? '/statement/transactions' : null}
      />,
    );
  }
  if (alerts.unreconciledBankLines) {
    const u = alerts.unreconciledBankLines;
    cards.push(
      <AlertCard
        key="unreconciled"
        label={t('attention.unreconciled.label')}
        icon={Scale}
        count={u.count}
        value={fmtCount(u.count)}
        hint={t('attention.unreconciled.hint', { count: u.accounts })}
        to={canBanking ? '/banking/reconciliation' : null}
      />,
    );
  }
  return { cards, ...result };
}
