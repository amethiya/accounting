import type { PlatformAnalyticsTrendsView } from '@books/shared';
import { useMemo } from 'react';

import { CardError } from './CardError.js';
import { formatCount, trendRows } from './format.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { ChartCard, LineChart } from '../../../shared/ui/index.js';

interface Props {
  data: PlatformAnalyticsTrendsView | undefined;
  error: unknown;
  onRetry: () => void;
  showFirms: boolean;
}

/** New companies, users and CA firms over the chosen window (T-2721 D1). */
export function GrowthTrendCard({ data, error, onRetry, showFirms }: Props) {
  const { t, i18n } = useAppTranslation('dashboard');
  const series = useMemo(
    () => [
      { key: 'newCompanies', label: t('overview.growth.companies'), color: 'chart1' as const },
      { key: 'newUsers', label: t('overview.growth.users'), color: 'chart2' as const },
      ...(showFirms ? [{ key: 'newCaFirms', label: t('overview.growth.caFirms'), color: 'chart3' as const }] : []),
    ],
    [showFirms, t],
  );
  const rows = useMemo(
    () => (data ? trendRows(data, { newCompanies: data.newCompanies, newUsers: data.newUsers, newCaFirms: data.newCaFirms }, i18n.language) : []),
    [data, i18n.language],
  );
  return (
    <ChartCard title={t('overview.growth.title')} description={t('overview.growth.description')} loading={!data && !error}>
      {error ? (
        <CardError error={error} onRetry={onRetry} />
      ) : (
        <LineChart
          data={rows}
          categoryKey="label"
          series={series}
          valueFormatter={(v) => formatCount(v, i18n.language)}
          categoryLabel={t('overview.period')}
          ariaLabel={t('overview.growth.title')}
        />
      )}
    </ChartCard>
  );
}
