import { PROFIT_VIEW_KEYS } from '@books/shared';
import { Landmark } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { signedBalance, useCashBank } from './useCashBank.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatDrCr } from '../../shared/lib/money.js';
import { BarChart, Button, Card, ChartCard, Skeleton } from '../../shared/ui/index.js';

/**
 * Cash and bank (T-4006 D1c): a horizontal bar per ledger beside a list with the exact Dr/Cr balance,
 * a link to each ledger statement and a total. Bar length is the only use of `Number()` (display
 * geometry); every printed figure comes from the server's decimal strings via `formatDrCr`.
 */
export function CashBankCard() {
  const { t } = useAppTranslation('dashboard');
  const asOf = useMemo(() => todayIso(), []);
  const canOpenLedgers = useAllPermissions(PROFIT_VIEW_KEYS);
  const canViewBooks = usePermission('accounting.view');
  const canLoad = canViewBooks && canOpenLedgers;
  const { data, isLoading, isError, retry } = useCashBank(asOf, canLoad);

  const chart = useMemo(() => {
    const labels = new Map<number, string>();
    const points = (data?.rows ?? []).map((row) => {
      const value = Number(signedBalance(row));
      labels.set(value, formatDrCr(row.amount, row.side));
      return { name: row.name, balance: value };
    });
    return { points, labels };
  }, [data]);

  const description = t('cash.description', { date: formatDate(asOf) });

  if (!canLoad) return null;

  if (isError) {
    return (
      <Card className="flex flex-col items-start gap-3 p-5">
        <h3 className="text-base font-semibold text-text">{t('cash.title')}</h3>
        <p className="text-sm text-text-muted">{t('cash.loadFailed')}</p>
        <Button type="button" size="sm" variant="secondary" onClick={retry}>
          {t('cash.retry')}
        </Button>
      </Card>
    );
  }

  const height = Math.max(200, Math.min(360, 56 + chart.points.length * 44));
  return (
    <section aria-labelledby="home-cash" className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <ChartCard
        className="lg:col-span-3"
        title={<span id="home-cash">{t('cash.title')}</span>}
        description={description}
        height={height}
        loading={isLoading}
        empty={!isLoading && chart.points.length === 0}
      >
        <BarChart
          layout="horizontal"
          data={chart.points}
          categoryKey="name"
          categoryLabel={t('cash.categoryLabel')}
          series={[{ key: 'balance', label: t('cash.series'), color: 'chart1' }]}
          valueFormatter={(value) => chart.labels.get(value) ?? ''}
          ariaLabel={t('cash.chartLabel')}
        />
      </ChartCard>

      <Card className="flex flex-col p-4 lg:col-span-2">
        <div className="mb-3 flex items-center gap-2">
          <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-md bg-primary-subtle text-primary">
            <Landmark className="h-4 w-4" />
          </span>
          <h3 className="text-base font-semibold text-text">{t('cash.listLabel')}</h3>
        </div>
        {isLoading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : data && data.rows.length > 0 ? (
          <ul className="flex flex-col divide-y divide-border">
            {data.rows.map((row) => (
              <li key={row.ledgerId} className="flex items-center justify-between gap-3 py-2 text-sm">
                {canOpenLedgers ? (
                  <Link
                    to={`/accounting/ledgers/${row.ledgerId}`}
                    className="min-w-0 truncate font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {row.name}
                  </Link>
                ) : (
                  <span className="min-w-0 truncate font-medium text-text">{row.name}</span>
                )}
                <span className="shrink-0 tabular-nums text-text">{formatDrCr(row.amount, row.side)}</span>
              </li>
            ))}
            <li className="flex items-center justify-between gap-3 border-t border-border-strong py-2 text-sm font-semibold text-text">
              <span>{t('cash.total')}</span>
              <span className="tabular-nums">{formatDrCr(data.totalAmount, data.totalSide)}</span>
            </li>
          </ul>
        ) : (
          <p className="text-sm text-text-muted">{t('cash.empty')}</p>
        )}
      </Card>
    </section>
  );
}
