import type { PracticeDashboardView } from '@books/shared';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { PracticeCardError } from './PracticeCardError.js';
import { enumLabel } from '../../../shared/i18n/enums.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { BarChart, ChartCard } from '../../../shared/ui/index.js';

const BUCKETS = ['lt24h', 'h24to72', 'd3to7', 'gt7d'] as const;
const MAX_TYPES = 5;
const LINK = 'font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface ReviewAgeingChartProps {
  review: PracticeDashboardView['review'] | undefined;
  isError: boolean;
  onRetry: () => void;
}

/**
 * Review queue age (T-2713 D2): the four age buckets as bars, the SLA line, and the top document types. The review inbox has
 * no age filter, so the chart links to the inbox and to its existing over-SLA filter (no new filter in this ticket).
 */
export function ReviewAgeingChart({ review, isError, onRetry }: ReviewAgeingChartProps) {
  const { t } = useAppTranslation('dashboard');
  const title = t('practice.dash.ageing.title');

  const points = useMemo(
    () => (review ? BUCKETS.map((key) => ({ bucket: t(`practice.dash.ageing.buckets.${key}`), count: review.ageing[key] })) : []),
    [review, t],
  );

  if (isError) return <PracticeCardError label={title} onRetry={onRetry} />;

  return (
    <ChartCard
      title={title}
      description={t('practice.dash.ageing.description')}
      height={400}
      loading={!review}
      empty={review !== undefined && review.submitted === 0}
    >
      {review ? (
        <div className="flex h-full flex-col gap-3">
          <div className="min-h-0 flex-1 basis-0">
            <BarChart
              data={points}
              categoryKey="bucket"
              categoryLabel={t('practice.dash.ageing.categoryLabel')}
              series={[{ key: 'count', label: t('practice.dash.ageing.seriesLabel'), color: 'chart1' }]}
              valueFormatter={(value) => String(Math.round(value))}
              ariaLabel={t('practice.dash.ageing.chartLabel')}
            />
          </div>
          <ReviewAgeingFooter review={review} />
        </div>
      ) : null}
    </ChartCard>
  );
}

/** The SLA line, links and by-type list under the bars. */
function ReviewAgeingFooter({ review }: { review: PracticeDashboardView['review'] }) {
  const { t, i18n } = useAppTranslation('dashboard');
  const types = review.byType.slice(0, MAX_TYPES);
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3 text-sm">
      <p className={review.overSla > 0 ? 'font-medium text-danger' : 'text-text-muted'}>
        {review.overSla > 0
          ? t('practice.dash.ageing.overSla', { count: review.overSla, hours: review.slaHours })
          : t('practice.dash.ageing.overSlaNone', { hours: review.slaHours })}
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {review.overSla > 0 ? (
          <Link to="/practice/review?overSla=1" className={LINK}>
            {t('practice.dash.ageing.viewOverSla')}
          </Link>
        ) : null}
        <Link to="/practice/review" className={LINK}>
          {t('practice.dash.ageing.viewAll')}
        </Link>
      </div>
      {types.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h4 className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('practice.dash.ageing.byType')}</h4>
          <ul className="flex flex-col gap-1">
            {types.map((row) => (
              <li key={row.documentType} className="flex items-center justify-between gap-3">
                <span className="truncate text-text">{enumLabel(t, 'reviewDocumentType', row.documentType as never)}</span>
                <span className="tabular-nums text-text-muted">{new Intl.NumberFormat(i18n.language).format(row.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
