import type { Gstr1Section, Gstr1SummaryView } from '@books/shared';
import { FileSpreadsheet, FileUp, Calculator } from 'lucide-react';
import { Link } from 'react-router-dom';

import { GstHeadAmounts, GstReturnStatusChip, convertPeriod, periodKind, periodRoute, useGstReturnPeriod, useItcMatchSummary } from '../../../entities/gst/index.js';
import { ExportGstReturnMenu } from '../../../features/export-gst-return/index.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { Button, SectionCard, Skeleton } from '../../../shared/ui/index.js';

const DOCS_SECTION: Gstr1Section = 'docs';

export interface GstReturnCardsProps {
  period: string;
  summary: Gstr1SummaryView | undefined;
  loading: boolean;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-text-muted">{label}</dt>
      <dd className="truncate text-lg font-semibold tabular-nums text-text">{value}</dd>
    </div>
  );
}

/** GSTR-1, GSTR-3B and GSTR-2B cards for one period (T-1911 D3 part 1). */
export function GstReturnCards({ period, summary, loading }: GstReturnCardsProps) {
  const { t } = useGstTranslation();
  const gstr1Status = useGstReturnPeriod('gstr1', period);
  const gstr3bStatus = useGstReturnPeriod('gstr3b', period);
  // "Documents issued" (Table 13) counts every posted invoice and credit note of the period; the other sections overlap it.
  const documents = summary?.sections.find((s) => s.section === DOCS_SECTION)?.documentCount ?? 0;
  const totals = summary?.totals;
  // GSTR-2B is monthly: a quarter shows its latest allowed month.
  const month = periodKind(period) === 'month' ? period : convertPeriod(period, 'month', todayIso());
  const twoB = useItcMatchSummary(month);
  const uploaded = twoB.data?.upload ?? null;
  const totalTax = totals ? sumMoney([totals.igst, totals.cgst, totals.sgst, totals.cess]) : null;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <SectionCard
        className="lg:col-span-2"
        title={
          <span className="flex items-center gap-2">
            <FileSpreadsheet aria-hidden="true" className="size-4 text-primary" />
            {t('gst:cards.gstr1.title')}
          </span>
        }
        description={t('gst:cards.gstr1.subtitle')}
        actions={gstr1Status.data ? <GstReturnStatusChip status={gstr1Status.data.status} /> : null}
      >
        {loading || !summary || !totals || totalTax === null ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Stat label={t('gst:cards.gstr1.documents')} value={String(documents)} />
              <Stat label={t('gst:cards.gstr1.taxable')} value={formatMoney(totals.taxable)} />
              <Stat label={t('gst:cards.gstr1.totalTax')} value={formatMoney(totalTax)} />
            </dl>
            <GstHeadAmounts igst={totals.igst} cgst={totals.cgst} sgst={totals.sgst} cess={totals.cess} />
            {documents === 0 ? <p className="text-sm text-text-muted">{t('gst:cards.gstr1.empty')}</p> : null}
            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
              <Button asChild size="sm">
                <Link to={periodRoute('/gst/gstr1', period)}>{t('gst:cards.gstr1.open')}</Link>
              </Button>
              <ExportGstReturnMenu returnType="gstr1" period={period} size="sm" variant="outline" />
            </div>
          </div>
        )}
      </SectionCard>

      <div className="flex flex-col gap-4">
        <SectionCard
          title={
            <span className="flex items-center gap-2">
              <Calculator aria-hidden="true" className="size-4 text-primary" />
              {t('gst:cards.gstr3b.title')}
            </span>
          }
          description={t('gst:cards.gstr3b.subtitle')}
          actions={gstr3bStatus.data ? <GstReturnStatusChip status={gstr3bStatus.data.status} /> : null}
        >
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-text-muted">{t('gst:cards.gstr3b.outputTax')}</p>
            {loading || totalTax === null ? (
              <Skeleton className="h-6 w-32" />
            ) : (
              <p className="text-lg font-semibold tabular-nums text-text">{formatMoney(totalTax)}</p>
            )}
            <p className="text-sm text-text-muted">{t('gst:cards.gstr3b.hint')}</p>
            <Button asChild size="sm" variant="outline" className="self-start">
              <Link to={periodRoute('/gst/gstr3b', period)}>{t('gst:cards.gstr3b.open')}</Link>
            </Button>
          </div>
        </SectionCard>

        <SectionCard
          title={
            <span className="flex items-center gap-2">
              <FileUp aria-hidden="true" className="size-4 text-primary" />
              {t('gst:cards.gstr2b.title')}
            </span>
          }
          description={t('gst:cards.gstr2b.subtitle')}
        >
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-text" aria-live="polite">
              {uploaded ? t('gst:cards.gstr2b.uploadedOn', { date: formatDate(uploaded.uploadedAt) }) : t('gst:cards.gstr2b.notUploaded')}
            </p>
            <p className="text-sm text-text-muted">{t('gst:cards.gstr2b.hint')}</p>
            <Button asChild size="sm" variant="outline" className="self-start">
              <Link to={periodRoute('/gst/gstr2b', month)}>{uploaded ? t('gst:cards.gstr2b.open') : t('gst:cards.gstr2b.upload')}</Link>
            </Button>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
