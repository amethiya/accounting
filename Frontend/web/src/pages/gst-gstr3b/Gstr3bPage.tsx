import { AlertTriangle, Calculator } from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  GstNotRegistered,
  GstPeriodPicker,
  formatGstPeriod,
  periodRoute,
  useGstPage,
  useGstr3b,
} from '../../entities/gst/index.js';
import { CreateSetoffAction, RecordPaymentAction } from '../../features/create-gst-vouchers/index.js';
import { ExportGstReturnMenu } from '../../features/export-gst-return/index.js';
import { GstReturnActions, GstReturnStatusBar } from '../../features/transition-gst-return/index.js';
import { GstDriftBanner } from '../../features/view-gst-drift/index.js';
import { htmlLang, useGstTranslation } from '../../shared/i18n/index.js';
import { formatMoney, sumMoney } from '../../shared/lib/money.js';
import { ApiErrorState, FadeIn, MoreActions, PageHeader, Skeleton } from '../../shared/ui/index.js';
import { GstBooksCheck } from '../../widgets/gst-books-check/index.js';
import { Gstr3bTables, NotClaimedPanel } from '../../widgets/gstr3b-tables/index.js';

const LINK = 'font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-text-muted">{label}</dt>
      <dd className={strong ? 'truncate text-lg font-semibold tabular-nums text-text' : 'truncate text-base font-semibold tabular-nums text-text'}>{value}</dd>
    </div>
  );
}

/**
 * `/gst/gstr3b?period=` (T-1914): the GSTR-3B laid out like the portal form, how credit is set off and the cash to pay, a check
 * against the ledgers, the return status (prepared, filed with the ARN, reopened) and the set-off and payment drafts.
 * Filing itself happens on the GST portal.
 */
export function Gstr3bPage() {
  const { t, i18n } = useGstTranslation();
  const { settings, period, setPeriod, readiness, registered, notRegistered } = useGstPage();
  const working = useGstr3b(period, registered);
  const language = htmlLang(i18n.language);
  const periodLabel = period ? formatGstPeriod(period, language) : '';
  const view = working.data;

  const header = (
    <PageHeader
      icon={Calculator}
      title={t('gst:gstr3b.page.title')}
      description={t('gst:gstr3b.page.description')}
      breadcrumbs={
        <Link to={period ? `/gst?period=${period}` : '/gst'} className="text-sm text-primary underline underline-offset-2">
          {t('gst:settings.back')}
        </Link>
      }
      primaryAction={period && registered ? <GstReturnActions returnType="gstr3b" period={period} which="primary" /> : null}
      secondaryActions={
        period && registered ? (
          <>
            <ExportGstReturnMenu returnType="gstr3b" period={period} variant="outline" />
            <MoreActions label={t('gst:gstr3b.moreActions')}>
              <CreateSetoffAction view={view} period={period} />
              <RecordPaymentAction view={view} period={period} />
            </MoreActions>
          </>
        ) : null
      }
    />
  );

  if (settings.isError) return <ApiErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('gst:gstr3b.what')} />;
  if (settings.isPending || period === null || readiness.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (readiness.isError) return <ApiErrorState error={readiness.error} onRetry={() => void readiness.refetch()} what={t('gst:gstr3b.what')} />;

  const errorCount = (view?.checks ?? []).filter((c) => c.severity === 'error').reduce((n, c) => n + c.count, 0);
  const taxPayable = view ? sumMoney([...Object.values(view.t61.liability.other), ...Object.values(view.t61.liability.rcm)]) : null;
  const creditUsed = view ? sumMoney(view.t61.utilisation.map((u) => u.amount)) : null;

  return (
    <div className="flex flex-col gap-6">
      {header}
      <div className="flex flex-col gap-2">
        <GstPeriodPicker value={period} onChange={setPeriod} />
        <p className="text-sm text-text-muted" aria-live="polite">
          {t('gst:period.showing', { period: periodLabel })}
        </p>
      </div>

      {notRegistered ? (
        <GstNotRegistered />
      ) : (
        <FadeIn>
          <div className="flex flex-col gap-4">
            <GstReturnStatusBar returnType="gstr3b" period={period} />
            <GstDriftBanner returnType="gstr3b" period={period} />

            {working.isError ? (
              <ApiErrorState error={working.error} onRetry={() => void working.refetch()} what={t('gst:gstr3b.what')} />
            ) : !view ? (
              <div className="flex flex-col gap-4" aria-busy="true">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-64 w-full" />
                <Skeleton className="h-64 w-full" />
              </div>
            ) : (
              <>
                {view.basisFallback ? (
                  <div role="status" className="flex flex-wrap items-center gap-2 rounded-md border border-warning bg-warning-subtle p-3 text-sm text-warning">
                    <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                    <span>{t('gst:gstr3b.basis.fallback')}</span>
                    <Link to={periodRoute('/gst/gstr2b', period.includes('-Q') ? view.range.to.slice(0, 7) : period)} className={LINK}>
                      {t('gst:gstr3b.basis.fallbackLink')}
                    </Link>
                  </div>
                ) : (
                  <p className="text-sm text-text-muted">{t(view.basis === 'matched_2b' ? 'gst:gstr3b.basis.matched2b' : 'gst:gstr3b.basis.books')}</p>
                )}

                {errorCount > 0 ? (
                  <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-warning bg-warning-subtle p-3 text-sm text-warning">
                    <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                    <span>{t('gst:gstr3b.problems', { count: errorCount })}</span>
                    <Link to={periodRoute('/gst/gstr1', period)} className={LINK}>
                      {t('gst:gstr3b.problemsLink')}
                    </Link>
                  </div>
                ) : null}

                <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-3">
                  <Stat label={t('gst:gstr3b.summary.taxPayable')} value={taxPayable ? formatMoney(taxPayable) : ''} />
                  <Stat label={t('gst:gstr3b.summary.creditUsed')} value={creditUsed ? formatMoney(creditUsed) : ''} />
                  <Stat label={t('gst:gstr3b.summary.cash')} value={formatMoney(view.t61.cashPayable.total)} strong />
                </dl>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                  <div className="min-w-0 xl:col-span-2">
                    <Gstr3bTables view={view} />
                  </div>
                  <div className="flex min-w-0 flex-col gap-4">
                    <GstBooksCheck rows={view.booksCheck} range={view.range} />
                    <NotClaimedPanel notClaimed={view.notClaimed} period={period} />
                  </div>
                </div>
              </>
            )}
          </div>
        </FadeIn>
      )}
    </div>
  );
}
