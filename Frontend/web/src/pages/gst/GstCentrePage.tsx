import { BadgeIndianRupee } from 'lucide-react';
import { Link } from 'react-router-dom';

import { GstPeriodPicker, periodRoute, useGstPeriod, useGstReadiness, useGstSettings, useGstr1Summary } from '../../entities/gst/index.js';
import { formatGstPeriod } from '../../entities/gst/index.js';
import { ApiError } from '../../shared/api/client.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { htmlLang, useGstTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, EmptyState, FadeIn, PageHeader, Skeleton } from '../../shared/ui/index.js';
import { GstReadinessChecklist } from '../../widgets/gst-readiness-checklist/index.js';
import { GstReturnCards, GstSectionStrip } from '../../widgets/gst-return-cards/index.js';
import { GstReturnsCalendar } from '../../widgets/gst-returns-calendar/index.js';

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-48 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

/** GST centre (T-1911 D3): pick a period, see the GSTR-1 and GSTR-3B cards, what needs fixing, and the section totals. */
export function GstCentrePage() {
  const { t, i18n } = useGstTranslation();
  const canEditCompany = usePermission('company.edit');
  const settings = useGstSettings();
  const { period, setPeriod } = useGstPeriod(settings.data?.returnFrequency);
  const readiness = useGstReadiness(period);
  const registered = readiness.data?.registered === true;
  const summary = useGstr1Summary(period, registered);

  const header = (
    <PageHeader
      icon={BadgeIndianRupee}
      title={t('gst:page.title')}
      description={t('gst:page.description')}
      secondaryActions={
        <Button asChild variant="outline">
          <Link to="/gst/settings">{t('gst:page.settingsLink')}</Link>
        </Button>
      }
      primaryAction={
        period ? (
          <Button asChild>
            <Link to={periodRoute('/gst/gstr1', period)}>{t('gst:page.openGstr1')}</Link>
          </Button>
        ) : null
      }
    />
  );

  if (settings.isError) {
    return <ApiErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('gst:what')} />;
  }
  if (settings.isPending || period === null || readiness.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <PageSkeleton />
      </div>
    );
  }
  if (readiness.isError) {
    return <ApiErrorState error={readiness.error} onRetry={() => void readiness.refetch()} what={t('gst:what')} />;
  }

  const notRegistered =
    readiness.data.registered === false ||
    (summary.error instanceof ApiError && summary.error.reason === 'GST_COMPANY_NOT_REGISTERED');

  return (
    <div className="flex flex-col gap-6">
      {header}
      <div className="flex flex-col gap-2">
        <GstPeriodPicker value={period} onChange={setPeriod} />
        <p className="text-sm text-text-muted" aria-live="polite">
          {t('gst:period.showing', { period: formatGstPeriod(period, htmlLang(i18n.language)) })}
        </p>
      </div>
      {notRegistered ? (
        <EmptyState
          icon={BadgeIndianRupee}
          title={t('gst:notRegistered.title')}
          description={canEditCompany ? t('gst:notRegistered.description') : t('gst:notRegistered.noPermission')}
          action={
            canEditCompany ? (
              <Button asChild>
                <Link to="/settings/company">{t('gst:notRegistered.action')}</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <FadeIn>
          <div className="flex flex-col gap-6">
            {summary.isError ? (
              <ApiErrorState error={summary.error} onRetry={() => void summary.refetch()} what={t('gst:what')} />
            ) : (
              <GstReturnCards period={period} summary={summary.data} loading={summary.isPending} />
            )}
            <GstReturnsCalendar period={period} />
            <GstReadinessChecklist readiness={readiness.data} />
            {summary.data ? <GstSectionStrip summary={summary.data} period={period} /> : null}
          </div>
        </FadeIn>
      )}
    </div>
  );
}
