import type { DashboardPeriodKey } from '@books/shared';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { useTopListLinks } from './drillDown.js';
import { useBusinessTop } from '../../../entities/dashboard/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, formatMoneyCompact, isPositiveMoney, sumMoney } from '../../../shared/lib/money.js';
import { Button, Card, CardSkeleton, DonutChart } from '../../../shared/ui/index.js';

// Design system section 8: never more than six slices, so five categories plus Others.
const LEGEND_SWATCH = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5', 'bg-chart-6'] as const;

/**
 * Expense analysis (T-2712 D2): a donut of the top expense categories for the dashboard period with a legend that prints each
 * amount. Loaded lazily by `BusinessDashboard` (it pulls in the charting library). `Number()` only sizes the slices.
 */
export function ExpenseAnalysisCard({ period, locale }: { period: DashboardPeriodKey; locale: string }) {
  const { t } = useAppTranslation('dashboard');
  const links = useTopListLinks();
  const query = useBusinessTop(period);
  const block = query.data?.expenseCategories ?? null;

  const model = useMemo(() => {
    if (!block) return null;
    const slices = block.rows.map((r) => ({
      id: r.id,
      name: r.name,
      total: r.total,
    }));
    if (isPositiveMoney(block.othersTotal))
      slices.push({
        id: 'others',
        name: t('business.expenses.others'),
        total: block.othersTotal,
      });
    const shown = slices.slice(0, 6);
    const data = shown.map((s) => ({ name: s.name, value: Number(s.total) }));
    const full = new Map<number, string>(shown.map((s) => [Number(s.total), formatMoney(s.total)]));
    return { shown, data, full, total: sumMoney(shown.map((s) => s.total)) };
  }, [block, t]);

  if (query.isLoading) {
    return (
      <Card className="flex flex-col gap-3 p-4" aria-busy="true">
        <h3 className="text-base font-semibold text-text">{t('business.expenses.title')}</h3>
        <CardSkeleton className="h-48" />
      </Card>
    );
  }
  if (query.isError) {
    return (
      <Card className="flex flex-col items-start gap-3 p-5">
        <h3 className="text-base font-semibold text-text">{t('business.expenses.title')}</h3>
        <p className="text-sm text-text-muted">{t('business.loadFailed', { label: t('business.expenses.title') })}</p>
        <Button type="button" size="sm" variant="secondary" onClick={() => void query.refetch()}>
          {t('business.retry')}
        </Button>
      </Card>
    );
  }
  if (!block || !model) return null;

  const window = query.data ? { dateFrom: query.data.period.from, dateTo: query.data.period.to } : null;
  const href = window ? links.report('expenses', window) : null;

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="min-w-0">
        <h3 className="text-base font-semibold text-text">{t('business.expenses.title')}</h3>
        <p className="text-sm text-text-muted">{t('business.expenses.description')}</p>
      </div>
      {model.shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-text-muted">{t('business.expenses.empty')}</p>
      ) : (
        <>
          <div className="h-48">
            <DonutChart
              data={model.data}
              categoryKey="name"
              valueKey="value"
              categoryLabel={t('business.expenses.categoryLabel')}
              valueLabel={t('business.expenses.valueLabel')}
              valueFormatter={(value) => model.full.get(value) ?? formatMoneyCompact(String(Math.round(value)), locale)}
              ariaLabel={t('business.expenses.chartLabel')}
              centerLabel={
                <span className="flex flex-col">
                  <span className="text-xs font-normal text-text-muted">{t('business.expenses.total')}</span>
                  <span title={formatMoney(model.total)}>{formatMoneyCompact(model.total, locale)}</span>
                </span>
              }
            />
          </div>
          <ul className="flex flex-col gap-2 text-sm">
            {model.shown.map((s, i) => (
              <li key={s.id} className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-sm ${LEGEND_SWATCH[i] ?? 'bg-chart-6'}`} />
                  <span className="truncate text-text" title={s.name}>
                    {s.name}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-text">{formatMoney(s.total)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {href ? (
        <Link
          to={href}
          className="self-start text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('business.expenses.viewReport')}
        </Link>
      ) : null}
    </Card>
  );
}
