import type { AdminHome } from '@books/shared';
import { Link } from 'react-router-dom';

import { formatCount, localeTag } from './format.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { BarChart, ChartCard, EmptyState } from '../../../shared/ui/index.js';

/** What the platform earned month by month, and the accounting firms that use it most (T-2733). A part the server withholds is left out. */
export function HomeCharts({ home }: { home: AdminHome }) {
  if (!home.money && !home.busiestFirms) return null;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {home.money ? <IncomeByMonth months={home.money.receivedByMonth} /> : null}
      {home.busiestFirms ? <BusiestFirms firms={home.busiestFirms} /> : null}
    </div>
  );
}

function IncomeByMonth({ months }: { months: NonNullable<AdminHome['money']>['receivedByMonth'] }) {
  const { t, i18n } = useAppTranslation('dashboard');
  const monthName = new Intl.DateTimeFormat(localeTag(i18n.language), { month: 'short', year: '2-digit', timeZone: 'UTC' });
  const short = new Intl.NumberFormat(localeTag(i18n.language), { style: 'currency', currency: 'INR', notation: 'compact' });
  const nothingYet = months.every((m) => Number(m.amount) === 0);
  return (
    <ChartCard title={t('income.title')} description={t('income.description')}>
      {nothingYet ? (
        <EmptyState variant="inline" title={t('income.empty')} />
      ) : (
        <BarChart
          // Number() only places the bars; the sums come from the server.
          data={months.map((m) => ({ month: m.month, amount: Number(m.amount) }))}
          categoryKey="month"
          categoryFormatter={(month) => monthName.format(new Date(`${month}-01T00:00:00Z`))}
          categoryLabel={t('overview.period')}
          series={[{ key: 'amount', label: t('income.series') }]}
          valueFormatter={(value) => formatMoney(value.toFixed(2))}
          axisFormatter={(value) => short.format(value)}
          ariaLabel={t('income.title')}
        />
      )}
    </ChartCard>
  );
}

function BusiestFirms({ firms }: { firms: NonNullable<AdminHome['busiestFirms']> }) {
  const { t, i18n } = useAppTranslation('dashboard');
  const most = firms[0]?.changes ?? 1;
  return (
    <ChartCard title={t('busiest.title')} description={t('busiest.description')}>
      {firms.length === 0 ? (
        <EmptyState variant="inline" title={t('busiest.empty')} />
      ) : (
        <ol className="flex h-full flex-col justify-around">
          {firms.map((firm) => (
            <li key={firm.id} className="flex flex-col gap-1.5 text-sm">
              <span className="flex items-baseline justify-between gap-3">
                <Link
                  to={`/firms/${firm.id}`}
                  className="truncate font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {firm.name}
                </Link>
                <span className="shrink-0 tabular-nums text-text-muted">{t('busiest.saved', { count: firm.changes, shown: formatCount(firm.changes, i18n.language) })}</span>
              </span>
              <span className="h-2.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                <span className="block h-full rounded-full bg-chart-1" style={{ width: `${(firm.changes / most) * 100}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </ChartCard>
  );
}
