import type { BusinessSummaryView, DashboardPeriodKey } from '@books/shared';
import { HandCoins, Landmark, ReceiptText, ShoppingCart, TrendingUp, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';

import type { DrillDownLinks } from './drillDown.js';
import { KpiTile } from './KpiTile.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDrCr, formatMoney, formatMoneyCompact, isPositiveMoney } from '../../../shared/lib/money.js';
import { Button, Skeleton } from '../../../shared/ui/index.js';

interface KpiRowProps {
  summary: BusinessSummaryView | undefined;
  period: DashboardPeriodKey;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  links: DrillDownLinks;
  /** `'en'` or `'hi'`: picks lakh/crore wording. */
  locale: string;
}

const GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3';

/** The six KPI tiles. A tile whose data is `null` (the server withheld it) is simply not rendered. */
export function KpiRow({ summary, period, isLoading, isError, onRetry, links, locale }: KpiRowProps) {
  const { t } = useAppTranslation('dashboard');
  const canCreateInvoice = usePermission('sales.create');

  if (isLoading) {
    return (
      <div className={GRID} aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 shadow-card">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-32" />
            <Skeleton className="h-4 w-40" />
          </div>
        ))}
      </div>
    );
  }
  if (isError || !summary) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-surface p-5 shadow-card">
        <p className="text-sm text-text-muted">{t('business.loadFailed', { label: t('business.title') })}</p>
        <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
          {t('business.retry')}
        </Button>
      </div>
    );
  }

  const compare = t(`business.compare.${period}`);
  const window = { dateFrom: summary.period.from, dateTo: summary.period.to };
  const { sales, purchases, expenses, cashBank, receivables, payables } = summary;
  const salesEmpty = sales !== null && !isPositiveMoney(sales.gross) && !isPositiveMoney(sales.returns);
  const salesLink = links.forPeriod('sales', window);

  return (
    <div className={GRID}>
      {sales ? (
        <KpiTile
          label={t('business.kpi.sales.label')}
          icon={TrendingUp}
          compact={formatMoneyCompact(sales.net, locale)}
          full={formatMoney(sales.net)}
          secondary={t('business.kpi.sales.secondary', {
            gross: formatMoney(sales.gross),
            returns: formatMoney(sales.returns),
          })}
          changePct={sales.changePct}
          changeTone="sales"
          compareLabel={compare}
          // An empty tile carries a create link instead of a drill-down: a link inside a link is invalid markup.
          href={salesEmpty && canCreateInvoice ? null : salesLink}
          {...(salesEmpty ? { hint: t('business.kpi.sales.empty') } : {})}
          footer={
            salesEmpty && canCreateInvoice ? (
              <Link
                to="/sales/invoices/new"
                className="font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('business.kpi.sales.create')}
              </Link>
            ) : undefined
          }
        />
      ) : null}
      {purchases ? (
        <KpiTile
          label={t('business.kpi.purchases.label')}
          icon={ShoppingCart}
          compact={formatMoneyCompact(purchases.net, locale)}
          full={formatMoney(purchases.net)}
          secondary={t('business.kpi.purchases.secondary', {
            gross: formatMoney(purchases.gross),
            returns: formatMoney(purchases.returns),
          })}
          changePct={purchases.changePct}
          compareLabel={compare}
          href={links.forPeriod('purchases', window)}
          {...(!isPositiveMoney(purchases.gross) && !isPositiveMoney(purchases.returns) ? { hint: t('business.kpi.purchases.empty') } : {})}
        />
      ) : null}
      {expenses ? (
        <KpiTile
          label={t('business.kpi.expenses.label')}
          icon={ReceiptText}
          compact={formatMoneyCompact(expenses.total, locale)}
          full={formatMoney(expenses.total)}
          secondary={t('business.kpi.expenses.secondary', {
            previous: formatMoney(expenses.previousTotal),
          })}
          changePct={expenses.changePct}
          compareLabel={compare}
          href={links.forPeriod('expenses', window)}
          {...(!isPositiveMoney(expenses.total) ? { hint: t('business.kpi.expenses.empty') } : {})}
        />
      ) : null}
      {cashBank ? (
        <KpiTile
          label={t('business.kpi.cashBank.label')}
          icon={Landmark}
          compact={`${cashBank.total.side === 'cr' && isPositiveMoney(cashBank.total.amount) ? '-' : ''}${formatMoneyCompact(cashBank.total.amount, locale)}`}
          full={formatDrCr(cashBank.total.amount, cashBank.total.side)}
          secondary={t('business.kpi.cashBank.secondary', {
            cash: formatDrCr(cashBank.cash.amount, cashBank.cash.side),
            bank: formatDrCr(cashBank.bank.amount, cashBank.bank.side),
          })}
          href={links.forPeriod('cashBank', window)}
          {...(cashBank.ledgerCount === 0 ? { hint: t('business.kpi.cashBank.empty') } : {})}
        />
      ) : null}
      {receivables ? (
        <KpiTile
          label={t('business.kpi.receivables.label')}
          icon={HandCoins}
          compact={formatMoneyCompact(receivables.openTotal, locale)}
          full={formatMoney(receivables.openTotal)}
          secondary={t('business.kpi.receivables.secondary', {
            overdue: formatMoney(receivables.overdue),
            count: receivables.partyCount,
          })}
          href={links.forPeriod('receivables', window)}
          {...(!isPositiveMoney(receivables.openTotal) ? { hint: t('business.kpi.receivables.empty') } : {})}
        />
      ) : null}
      {payables ? (
        <KpiTile
          label={t('business.kpi.payables.label')}
          icon={Wallet}
          compact={formatMoneyCompact(payables.openTotal, locale)}
          full={formatMoney(payables.openTotal)}
          secondary={t('business.kpi.payables.secondary', {
            overdue: formatMoney(payables.overdue),
            count: payables.partyCount,
          })}
          href={links.forPeriod('payables', window)}
          {...(!isPositiveMoney(payables.openTotal) ? { hint: t('business.kpi.payables.empty') } : {})}
        />
      ) : null}
    </div>
  );
}
