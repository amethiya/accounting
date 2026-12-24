import type { PlatformAnalyticsTrendsView } from '@books/shared';
import { useMemo } from 'react';

import { formatCount, trendRows } from './format.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { AreaChart, ChartCard } from '../../../shared/ui/index.js';

/** Sign-ins and active users. The page renders this only when the server returned the series (audit.view + platform scope). */
export function ActivityTrendCard({ data }: { data: PlatformAnalyticsTrendsView }) {
  const { t, i18n } = useAppTranslation('dashboard');
  const rows = useMemo(() => trendRows(data, { signIns: data.signIns, activeUsers: data.activeUsers }, i18n.language), [data, i18n.language]);
  return (
    <ChartCard title={t('overview.activity.title')} description={t('overview.activity.description')}>
      <AreaChart
        data={rows}
        categoryKey="label"
        series={[
          { key: 'signIns', label: t('overview.activity.signIns'), color: 'chart1' },
          { key: 'activeUsers', label: t('overview.activity.activeUsers'), color: 'chart2' },
        ]}
        valueFormatter={(v) => formatCount(v, i18n.language)}
        categoryLabel={t('overview.period')}
        ariaLabel={t('overview.activity.title')}
      />
    </ChartCard>
  );
}
