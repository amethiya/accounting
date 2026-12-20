import { ListTree } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import {
  GstNotRegistered,
  GstPeriodPicker,
  formatGstPeriod,
  periodRoute,
  useGstPage,
  useGstr1Section,
  useGstr1Summary,
} from '../../entities/gst/index.js';
import { ExportGstReturnMenu } from '../../features/export-gst-return/index.js';
import { htmlLang, useGstTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, FadeIn, FilterBar, PageHeader, Skeleton } from '../../shared/ui/index.js';
import { Gstr1SectionTable, HsnSplitToggle, filterHsnRows } from '../../widgets/gstr1-section-table/index.js';
import type { HsnSplitFilter } from '../../widgets/gstr1-section-table/index.js';

/** The API's largest page; the HSN table is filtered in the browser, so it needs every row. */
const HSN_PAGE_SIZE = 200;

/**
 * `/gst/hsn-summary?period=` (T-1912 D4): the HSN section on its own page (Table 12), with an HSN-starts-with filter and the
 * B2B/B2C toggle. The export button downloads the working paper, which carries the HSN sheet.
 */
export function HsnSummaryPage() {
  const { t, i18n } = useGstTranslation();
  const { settings, period, setPeriod, readiness, registered, notRegistered } = useGstPage();
  const summary = useGstr1Summary(period, registered);
  const query = useGstr1Section('hsn', period, { page: 1, pageSize: HSN_PAGE_SIZE }, registered);
  const [prefix, setPrefix] = useState('');
  const [split, setSplit] = useState<HsnSplitFilter>('all');
  useEffect(() => {
    setSplit('all');
  }, [period]);

  const periodLabel = period ? formatGstPeriod(period, htmlLang(i18n.language)) : '';

  const header = (
    <PageHeader
      icon={ListTree}
      title={t('gst:hsn.page.title')}
      description={t('gst:hsn.page.description')}
      breadcrumbs={
        <Link to={period ? `/gst?period=${period}` : '/gst'} className="text-sm text-primary underline underline-offset-2">
          {t('gst:settings.back')}
        </Link>
      }
      primaryAction={period && registered ? <ExportGstReturnMenu returnType="gstr1" period={period} formats={['working_xlsx']} /> : null}
    />
  );

  if (settings.isError) {
    return <ApiErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('gst:what')} />;
  }
  if (settings.isPending || period === null || readiness.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (readiness.isError) {
    return <ApiErrorState error={readiness.error} onRetry={() => void readiness.refetch()} what={t('gst:what')} />;
  }

  const data = query.data?.section === 'hsn' ? query.data : undefined;
  const showSplit = summary.data?.rulesUsed.hsnSplit === true;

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
            <p className="text-sm text-text-muted">
              {t('gst:hsn.info')}{' '}
              <Link to="/gst/settings#units" className="font-medium text-primary underline underline-offset-2">
                {t('gst:hsn.unitMapping')}
              </Link>
              {' · '}
              <Link to={periodRoute('/gst/gstr1', period, { section: 'hsn' })} className="font-medium text-primary underline underline-offset-2">
                {t('gst:hsn.openInGstr1')}
              </Link>
            </p>
            <FilterBar
              search={{ value: prefix, onChange: (v) => setPrefix(v.replace(/\D/g, '')), placeholder: t('gst:hsn.filter') }}
              {...(data ? { resultCount: t('gst:hsn.count', { count: filterHsnRows(data.rows, split, prefix).length }) } : {})}
            >
              {showSplit ? <HsnSplitToggle value={split} onChange={setSplit} /> : null}
            </FilterBar>
            {query.isError ? (
              <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:what')} />
            ) : (
              <Gstr1SectionTable data={data} loading={query.isPending || (query.data !== undefined && data === undefined)} periodLabel={periodLabel} hsnSplit={split} hsnPrefix={prefix} />
            )}
          </div>
        </FadeIn>
      )}
    </div>
  );
}
