import { BUSINESS_CHART_KEYS, DEFAULT_DASHBOARD_LAYOUT, PRACTICE_CHART_KEYS } from '@books/shared';
import type { DashboardChartKey, DashboardName, DashboardPeriodKey, DashboardWidgetKey } from '@books/shared';
import { Fragment } from 'react';
import type { ReactNode } from 'react';

import { DashboardChart } from './DashboardChart.js';
import { useDashboardLayout } from '../../entities/dashboard/index.js';
import { CardSkeleton } from '../../shared/ui/index.js';

const CHARTS = new Set<string>([...BUSINESS_CHART_KEYS, ...PRACTICE_CHART_KEYS]);
const isChart = (key: DashboardWidgetKey): key is DashboardChartKey => CHARTS.has(key);

interface DashboardCardsProps {
  dashboard: DashboardName;
  /** The cards that are not one of the dashboard charts, by key. One left out is not shown. */
  cards: Partial<Record<DashboardWidgetKey, ReactNode>>;
  period?: DashboardPeriodKey;
  firmId?: string;
}

/** The cards of a dashboard, as this person chose them (T-2732). If the choice cannot be read, the standard dashboard. */
export function DashboardCards({ dashboard, cards, ...chartProps }: DashboardCardsProps) {
  const layout = useDashboardLayout(dashboard);
  const widgets = layout.data?.widgets ?? DEFAULT_DASHBOARD_LAYOUT[dashboard];
  return (
    // Dense: a half-width card fills the gap a full-width one would leave.
    <div className="grid grid-flow-row-dense grid-cols-1 gap-4 lg:grid-cols-2">
      {layout.isPending ? (
        <CardSkeleton className="h-80 lg:col-span-2" />
      ) : (
        widgets.filter((w) => w.shown).map((w) => (isChart(w.key) ? <DashboardChart key={w.key} chart={w.key} {...chartProps} /> : <Fragment key={w.key}>{cards[w.key]}</Fragment>))
      )}
    </div>
  );
}
