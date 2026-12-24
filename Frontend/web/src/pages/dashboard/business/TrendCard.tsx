import type { BusinessTrendsView } from '@books/shared';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { monthWindow } from './drillDown.js';
import type { DrillDownLinks } from './drillDown.js';
import { useBusinessTrends } from '../../../entities/dashboard/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, formatMoneyCompact } from '../../../shared/lib/money.js';
import { BarChart, Button, Card, ChartCard, SegmentedControl } from '../../../shared/ui/index.js';

type SeriesKey = 'sales' | 'purchases' | 'expenses';
const SERIES: { key: SeriesKey; color: 'chart1' | 'chart2' | 'chart3' }[] = [
  { key: 'sales', color: 'chart1' },
  { key: 'purchases', color: 'chart2' },
  { key: 'expenses', color: 'chart3' },
];

interface TrendCardProps {
  links: DrillDownLinks;
  locale: string;
}

/**
 * The monthly trend (T-2711 D4). Loaded lazily by `BusinessDashboard` so the charting library stays out of the first paint
 * (T-4219). `Number()` is used only to place bars; every printed figure is formatted from the server's decimal strings.
 */
export function TrendCard({ links, locale }: TrendCardProps) {
  const { t, i18n } = useAppTranslation('dashboard');
  const [months, setMonths] = useState<'6' | '12'>('12');
  const query = useBusinessTrends(months === '6' ? 6 : 12);
  const data: BusinessTrendsView | undefined = query.data;

  const chart = useMemo(() => {
    if (!data) return null;
    const active = SERIES.filter((s) => data[s.key] !== null);
    const formatMonth = new Intl.DateTimeFormat(i18n.language, {
      month: 'short',
      year: '2-digit',
    });
    const full = new Map<number, string>();
    const points = data.months.map((month, index) => {
      const [year = 0, mon = 1] = month.split('-').map((part) => Number.parseInt(part, 10));
      const row: Record<string, string | number> = {
        month,
        label: formatMonth.format(new Date(year, mon - 1, 1)),
      };
      for (const s of active) {
        const raw = data[s.key]?.[index] ?? '0';
        row[s.key] = Number(raw);
        full.set(Number(raw), formatMoney(raw));
      }
      return row;
    });
    return { active, points, full };
  }, [data, i18n.language]);

  if (query.isError) {
    return (
      <Card className="flex flex-col items-start gap-3 p-5 lg:col-span-2">
        <h3 className="text-base font-semibold text-text">{t('business.trend.title')}</h3>
        <p className="text-sm text-text-muted">{t('business.loadFailed', { label: t('business.trend.title') })}</p>
        <Button type="button" size="sm" variant="secondary" onClick={() => void query.refetch()}>
          {t('business.retry')}
        </Button>
      </Card>
    );
  }
  // Every series withheld by the server: nothing to chart, so the card is not shown.
  if (chart && chart.active.length === 0) return null;

  const registerLinks = (chart?.active ?? []).flatMap((s) => {
    const first = data?.months[0];
    const last = data?.months[data.months.length - 1];
    if (!first || !last) return [];
    const href = links.register(s.key, {
      dateFrom: monthWindow(first).dateFrom,
      dateTo: monthWindow(last).dateTo,
    });
    return href ? [{ key: s.key, href, name: t(`business.trend.series.${s.key}`) }] : [];
  });

  return (
    <ChartCard
      className="lg:col-span-2"
      title={t('business.trend.title')}
      description={t('business.trend.caption')}
      height={300}
      loading={query.isLoading}
      empty={!query.isLoading && (chart?.points.length ?? 0) === 0}
      actions={
        <SegmentedControl
          aria-label={t('business.trend.range.label')}
          value={months}
          onValueChange={(v) => setMonths(v === '6' ? '6' : '12')}
          options={[
            { value: '6', label: t('business.trend.range.six') },
            { value: '12', label: t('business.trend.range.twelve') },
          ]}
        />
      }
    >
      {chart ? (
        <div className="flex h-full flex-col gap-2">
          <div className="min-h-0 flex-1 overflow-x-auto">
            <div className="h-full min-w-[480px]">
              <BarChart
                data={chart.points}
                categoryKey="label"
                categoryLabel={t('business.trend.categoryLabel')}
                series={chart.active.map((s) => ({
                  key: s.key,
                  label: t(`business.trend.series.${s.key}`),
                  color: s.color,
                }))}
                valueFormatter={(value) => chart.full.get(value) ?? formatMoneyCompact(String(Math.round(value)), locale)}
                ariaLabel={t('business.trend.chartLabel')}
              />
            </div>
          </div>
          {registerLinks.length > 0 ? (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {registerLinks.map((l) => (
                <li key={l.key}>
                  <Link
                    to={l.href}
                    className="font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t('business.trend.openRegister', { name: l.name })}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </ChartCard>
  );
}
