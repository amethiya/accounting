import { ArrowLeft } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';

import { useYearEndOverview } from '../../entities/financial-year/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useYearEndTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Alert, ApiErrorState, FadeIn, PageSkeleton } from '../../shared/ui/index.js';
import { YearEndHistory, YearEndSummary } from '../../widgets/year-end-summary/index.js';
import { YearEndDone, YearEndWizard } from '../../widgets/year-end-wizard/index.js';

const DONE_STEP = '4';

/** `/accounting/year-end/:fyId` (T-2011 D1): the closing wizard of an open year, or what closing did for a closed one. */
export function YearEndPage() {
  const { t } = useYearEndTranslation();
  const { fyId = '' } = useParams();
  const [params] = useSearchParams();
  const canApprove = usePermission('accounting.approve');
  const query = useYearEndOverview(fyId);
  const overview = query.data;

  if (query.isError && !overview) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('yearEnd:what')} />;
  if (!overview) return <PageSkeleton variant="form" />;

  const canAct = canApprove && !overview.practiceControlled;
  const { financialYear } = overview;
  const closed = overview.status === 'closed';
  return (
    <FadeIn className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Link
          to="/accounting/year-end"
          className="inline-flex w-fit items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t('yearEnd:page.back')}
        </Link>
        <h2 className="text-lg font-semibold text-text">{t(closed ? 'yearEnd:page.closedTitle' : 'yearEnd:page.closeTitle', { label: financialYear.label })}</h2>
        <p className="text-sm tabular-nums text-text-muted">
          {formatDate(financialYear.startDate)} - {formatDate(financialYear.endDate)}
        </p>
      </div>
      {canApprove && overview.practiceControlled ? <Alert tone="info" title={t('yearEnd:practiceControlled')} /> : null}
      {closed && params.get('step') === DONE_STEP ? (
        <YearEndDone overview={overview} />
      ) : closed ? (
        <YearEndSummary overview={overview} canAct={canAct} />
      ) : (
        <>
          {/* A different year starts with no ticks and the suggested shares. */}
          <YearEndWizard key={financialYear.id} overview={overview} checking={query.isFetching} onRecheck={() => void query.refetch()} canAct={canAct} />
          <YearEndHistory history={overview.history} />
        </>
      )}
    </FadeIn>
  );
}
