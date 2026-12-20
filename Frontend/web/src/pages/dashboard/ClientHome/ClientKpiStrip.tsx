import { HandCoins, Landmark, ShoppingCart, TrendingUp } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useBusinessSummary } from '../../../entities/dashboard/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDrCr, formatMoney, formatMoneyCompact, isPositiveMoney } from '../../../shared/lib/money.js';
import { Button, Skeleton, StatCard } from '../../../shared/ui/index.js';
import { useDrillDown } from '../business/drillDown.js';

function Tile({
  label,
  icon,
  compact,
  full,
  href,
}: {
  label: string;
  icon: LucideIcon;
  compact: string;
  full: string;
  href: string | null;
}) {
  const { t } = useAppTranslation('dashboard');
  return (
    <StatCard
      label={label}
      icon={icon}
      value={
        <span title={full}>
          <span aria-hidden="true">{compact}</span>
          <span className="sr-only">{full}</span>
        </span>
      }
      description={t('client.kpi.fyToDate')}
      {...(href ? { href, linkComponent: Link } : {})}
    />
  );
}

/**
 * Four compact figures for the owner of a firm-managed company (T-2712 D5): Sales, Purchases, Receivables, Cash and bank,
 * financial year to date. A tile the server withheld (no permission) is absent; the strip is absent when all are. No period
 * selector here: the full dashboard is for the accountant's side.
 */
export function ClientKpiStrip() {
  const { t, i18n } = useAppTranslation('dashboard');
  const links = useDrillDown();
  const query = useBusinessSummary('thisFy');
  const locale = i18n.language;

  if (query.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 shadow-card">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-32" />
          </div>
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-surface p-5 shadow-card">
        <p className="text-sm text-text-muted">{t('business.loadFailed', { label: t('client.kpi.title') })}</p>
        <Button type="button" size="sm" variant="secondary" onClick={() => void query.refetch()}>
          {t('business.retry')}
        </Button>
      </div>
    );
  }
  const data = query.data;
  if (!data) return null;
  const { sales, purchases, receivables, cashBank } = data;
  if (!sales && !purchases && !receivables && !cashBank) return null;
  const window = { dateFrom: data.period.from, dateTo: data.period.to };

  return (
    <section aria-label={t('client.kpi.title')} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {sales ? (
        <Tile
          label={t('business.kpi.sales.label')}
          icon={TrendingUp}
          compact={formatMoneyCompact(sales.net, locale)}
          full={formatMoney(sales.net)}
          href={links.forPeriod('sales', window)}
        />
      ) : null}
      {purchases ? (
        <Tile
          label={t('business.kpi.purchases.label')}
          icon={ShoppingCart}
          compact={formatMoneyCompact(purchases.net, locale)}
          full={formatMoney(purchases.net)}
          href={links.forPeriod('purchases', window)}
        />
      ) : null}
      {receivables ? (
        <Tile
          label={t('business.kpi.receivables.label')}
          icon={HandCoins}
          compact={formatMoneyCompact(receivables.openTotal, locale)}
          full={formatMoney(receivables.openTotal)}
          href={links.forPeriod('receivables', window)}
        />
      ) : null}
      {cashBank ? (
        <Tile
          label={t('business.kpi.cashBank.label')}
          icon={Landmark}
          compact={`${cashBank.total.side === 'cr' && isPositiveMoney(cashBank.total.amount) ? '-' : ''}${formatMoneyCompact(cashBank.total.amount, locale)}`}
          full={formatDrCr(cashBank.total.amount, cashBank.total.side)}
          href={links.forPeriod('cashBank', window)}
        />
      ) : null}
    </section>
  );
}
