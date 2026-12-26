import { DASHBOARD_DEFAULT_PERIOD, dashboardPeriodKey } from '@books/shared';
import type { DashboardPeriodKey } from '@books/shared';
import { lazy, Suspense, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import { AgeingCard } from './AgeingCard.js';
import { useDrillDown } from './drillDown.js';
import { GstSnapshotCard } from './GstSnapshotCard.js';
import { KpiRow } from './KpiRow.js';
import { PeriodSelect } from './PeriodSelect.js';
import { TopListsCard } from './TopListsCard.js';
import { useBusinessSummary } from '../../../entities/dashboard/index.js';
import { ChooseCardsButton } from '../../../features/choose-dashboard-cards/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { Skeleton } from '../../../shared/ui/index.js';
import { BusinessNoteCard } from '../../../widgets/ai-business-note/index.js';
import { DashboardCards } from '../../../widgets/dashboard-charts/index.js';
import { NoticesCard, SmallSuppliersCard, TaxDeductedCard } from '../WatchCards.js';

// The trend chart pulls in the charting library, so it loads after the first paint (T-4219).
const TrendCard = lazy(() => import('./TrendCard.js').then((m) => ({ default: m.TrendCard })));
// Same for the expense donut (T-2712).
const ExpenseAnalysisCard = lazy(() =>
  import('./ExpenseAnalysisCard.js').then((m) => ({
    default: m.ExpenseAnalysisCard,
  })),
);

/**
 * The company Home business dashboard, parts 1 and 2 (T-2711, T-2712): period selector (kept in `?period=`), six KPI tiles, then
 * the cards this person chose (T-2732): charts, monthly trend, ageing, top lists, expense analysis, GST snapshot. Nothing is shown when the server withheld every tile.
 * `showTiles` is off on the client home, which has its own row of figures.
 */
export function BusinessDashboard({ showTiles = true }: { showTiles?: boolean }) {
  const { t, i18n } = useAppTranslation('dashboard');
  const [params, setParams] = useSearchParams();
  const parsed = dashboardPeriodKey.safeParse(params.get('period'));
  const period: DashboardPeriodKey = parsed.success ? parsed.data : DASHBOARD_DEFAULT_PERIOD;
  const links = useDrillDown();
  const summary = useBusinessSummary(period);
  const locale = i18n.language;

  const setPeriod = useCallback(
    (next: DashboardPeriodKey) => {
      setParams(
        (prev) => {
          const out = new URLSearchParams(prev);
          out.set('period', next);
          return out;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const data = summary.data;
  const range = useMemo(
    () =>
      data
        ? t('business.period.range', {
            from: formatDate(data.period.from),
            to: formatDate(data.period.to),
          })
        : null,
    [data, t],
  );

  const allWithheld =
    data !== undefined &&
    data.sales === null &&
    data.purchases === null &&
    data.expenses === null &&
    data.cashBank === null &&
    data.receivables === null &&
    data.payables === null;
  if (allWithheld) return null;

  const showTrend = data === undefined || data.sales !== null || data.purchases !== null || data.expenses !== null;

  return (
    <section aria-labelledby="home-business" className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h2 id="home-business" className="text-lg font-semibold text-text">
            {t('business.title')}
          </h2>
          <p className="text-sm text-text-muted">{range ?? t('business.description')}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <PeriodSelect value={period} onChange={setPeriod} />
          <ChooseCardsButton dashboard="business" />
        </div>
      </div>
      {showTiles ? (
        <KpiRow
          summary={data}
          period={period}
          isLoading={summary.isLoading}
          isError={summary.isError}
          onRetry={() => void summary.refetch()}
          links={links}
          locale={locale}
        />
      ) : null}
      <BusinessNoteCard />
      <DashboardCards
        dashboard="business"
        period={period}
        cards={{
          trend: showTrend ? (
            <Suspense fallback={<Skeleton className="h-80 w-full lg:col-span-2" />}>
              <TrendCard links={links} locale={locale} />
            </Suspense>
          ) : null,
          ageing: (
            <AgeingCard
              summary={data}
              isLoading={summary.isLoading}
              isError={summary.isError}
              onRetry={() => void summary.refetch()}
              links={links}
            />
          ),
          topLists: <TopListsCard period={period} />,
          expenses: (
            <Suspense fallback={<Skeleton className="h-80 w-full" />}>
              <ExpenseAnalysisCard period={period} locale={locale} />
            </Suspense>
          ),
          gstReturn: <GstSnapshotCard />,
          notices: <NoticesCard />,
          taxDeducted: <TaxDeductedCard />,
          smallSuppliers: <SmallSuppliersCard />,
        }}
      />
    </section>
  );
}
