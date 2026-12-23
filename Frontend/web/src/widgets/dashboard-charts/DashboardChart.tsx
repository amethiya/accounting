import { DASHBOARD_DEFAULT_PERIOD } from '@books/shared';
import type { DashboardChart as Chart, DashboardChartKey, DashboardPeriodKey } from '@books/shared';
import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';

import { CHART_LOOKS } from './charts.js';
import type { ChartLook } from './charts.js';
import { useDashboardChart } from '../../entities/dashboard/index.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { useSeen } from '../../shared/hooks/useSeen.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Button, ChartCard, EmptyState, Skeleton } from '../../shared/ui/index.js';

// The charting library loads with the first chart, not with the page.
const ChartDrawing = lazy(() => import('./ChartDrawing.js'));

const isEmpty = (chart: Chart) => chart.rows.every((row) => row.values.every((v) => v === null || Number(v) === 0));

/**
 * One dashboard chart, by its key. It asks for its figures when it is about to be seen, and leaves itself out when the
 * server says this person may not see it. `period` matters to charts of a period, `firmId` to an accounting firm's charts.
 */
export function DashboardChart({ chart: key, period = DASHBOARD_DEFAULT_PERIOD, firmId }: { chart: DashboardChartKey; period?: DashboardPeriodKey; firmId?: string }) {
  const { t } = useAppTranslation('dashboard');
  const { ref, seen } = useSeen<HTMLDivElement>();
  const query = useDashboardChart(key, { period, firmId }, seen);
  const look = CHART_LOOKS[key];
  const chart = query.data?.chart;
  const title = t(`charts.${key}.title`);

  if (chart === null) return null;

  return (
    <div ref={ref}>
      <ChartCard title={title} description={t(`charts.${key}.hint`)} height={300} loading={!chart && !query.isError} className="h-full">
        {query.isError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-text-muted">
            <p>{t('business.loadFailed', { label: title })}</p>
            <Button type="button" size="sm" variant="secondary" onClick={() => void query.refetch()}>
              {t('business.retry')}
            </Button>
          </div>
        ) : chart ? (
          <div className="flex h-full flex-col gap-2">
            <div className="min-h-0 flex-1">
              {isEmpty(chart) ? (
                <div className="flex h-full items-center justify-center">
                  <EmptyState variant="inline" title={t(`charts.${key}.empty`)} />
                </div>
              ) : (
                <Suspense fallback={<Skeleton className="h-full w-full" />}>
                  <ChartDrawing chart={chart} look={look} title={title} />
                </Suspense>
              )}
            </div>
            <ChartPageLink link={look.link} chart={chart} label={t(`charts.${key}.link`)} />
          </div>
        ) : null}
      </ChartCard>
    </div>
  );
}

function ChartPageLink({ link, chart, label }: { link: ChartLook['link']; chart: Chart; label: string }) {
  const allowed = useAllPermissions(link.needs);
  if (!allowed) return null;
  return (
    <Link
      to={link.withDates ? `${link.to}?dateFrom=${chart.from}&dateTo=${chart.to}` : link.to}
      className="self-start text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
    </Link>
  );
}
