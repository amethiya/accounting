import { GSTR1_SECTIONS } from '@books/shared';
import type { Gstr1Section } from '@books/shared';
import { AlertTriangle, FileSpreadsheet } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { ExcludedDocumentsDrawer } from './ExcludedDocumentsDrawer.js';
import {
  GstNotRegistered,
  GstPeriodPicker,
  formatGstPeriod,
  useGstPage,
  useGstr1Hsn,
  useGstr1Section,
  useGstr1Summary,
} from '../../entities/gst/index.js';
import { ExportGstReturnMenu } from '../../features/export-gst-return/index.js';
import { GstReturnStatusBar } from '../../features/transition-gst-return/index.js';
import { GstDriftBanner } from '../../features/view-gst-drift/index.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { htmlLang, useGstTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import {
  ApiErrorState,
  Button,
  Drawer,
  FadeIn,
  PageHeader,
  Pagination,
  SearchInput,
  SegmentedControl,
  Skeleton,
} from '../../shared/ui/index.js';
import { GstReadinessChecklist } from '../../widgets/gst-readiness-checklist/index.js';
import { Gstr1SectionTable, HsnSplitToggle } from '../../widgets/gstr1-section-table/index.js';
import type { HsnSplitFilter } from '../../widgets/gstr1-section-table/index.js';

const PAGE_SIZE_DEFAULT = 50;
/** Sections whose rows are documents, so the search box applies (the server searches number and party). */
const SEARCHABLE: ReadonlySet<Gstr1Section> = new Set(['b2b', 'b2cl', 'cdnr', 'cdnur', 'exp']);
/** The whole-section totals bar makes no sense for the nil split, the documents-issued ranges or the list of online shops. */
const NO_TOTALS_BAR: ReadonlySet<Gstr1Section> = new Set(['nil', 'docs', 'eco']);

function parseSection(raw: string | null): Gstr1Section {
  return (GSTR1_SECTIONS as readonly string[]).includes(raw ?? '') ? (raw as Gstr1Section) : 'b2b';
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-text-muted">{label}</dt>
      <dd className="truncate text-base font-semibold tabular-nums text-text">{value}</dd>
    </div>
  );
}

/**
 * `/gst/gstr1?period=&section=` (T-1912 D2/D3): the accountant reviews GSTR-1 section by section, opens any document behind a
 * figure, sees what was left out, and exports the offline-tool file. Filing itself happens on the GST portal.
 */
export function Gstr1Page() {
  const { t, i18n } = useGstTranslation();
  const { settings, period, setPeriod, readiness, registered, notRegistered } = useGstPage();
  const summary = useGstr1Summary(period, registered);
  const [params, setParams] = useSearchParams();
  const section = parseSection(params.get('section'));
  const [searchInput, setSearchInput] = useState('');
  const debounced = useDebouncedValue(searchInput.trim(), 300);
  const search = SEARCHABLE.has(section) && debounced.length >= 2 ? debounced : undefined;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_DEFAULT);
  const [hsnSplit, setHsnSplit] = useState<HsnSplitFilter>('all');
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [excludedOpen, setExcludedOpen] = useState(false);

  // A new section, period or search starts at the first page.
  useEffect(() => {
    setPage(1);
  }, [section, period, search, pageSize]);
  useEffect(() => {
    setHsnSplit('all');
  }, [period]);
  useEffect(() => {
    setSearchInput('');
  }, [section, period]);

  // The HSN table is filtered in the browser (B2B/B2C), so it loads every row; the other sections load a page at a time.
  const isHsn = section === 'hsn';
  const hsnQuery = useGstr1Hsn(period, registered && isHsn);
  const pagedQuery = useGstr1Section(section, period, { page, pageSize, ...(search ? { search } : {}) }, registered && !isHsn);
  const sectionQuery = isHsn ? hsnQuery : pagedQuery;
  const language = htmlLang(i18n.language);
  const periodLabel = period ? formatGstPeriod(period, language) : '';

  const counts = useMemo(() => {
    const map = new Map<Gstr1Section, number>();
    for (const s of summary.data?.sections ?? []) map.set(s.section, s.documentCount);
    return map;
  }, [summary.data]);
  const tabOptions = GSTR1_SECTIONS.map((key) => ({
    value: key,
    label: summary.data ? `${t(`gst:gstr1.section.${key}.title`)} (${counts.get(key) ?? 0})` : t(`gst:gstr1.section.${key}.title`),
  }));

  const errorCount = (readiness.data?.checks ?? []).filter((c) => c.severity === 'error').reduce((n, c) => n + c.count, 0);
  const excludedCount = (readiness.data?.checks ?? [])
    .filter((c) => c.code === 'late_credit_note' || c.code === 'pending_documents')
    .reduce((n, c) => n + c.count, 0);
  const sectionTotals = summary.data?.sections.find((s) => s.section === section);

  const header = (
    <PageHeader
      icon={FileSpreadsheet}
      title={t('gst:gstr1.page.title')}
      description={t('gst:gstr1.page.description')}
      breadcrumbs={
        <Link to={period ? `/gst?period=${period}` : '/gst'} className="text-sm text-primary underline underline-offset-2">
          {t('gst:settings.back')}
        </Link>
      }
      primaryAction={period && registered ? <ExportGstReturnMenu returnType="gstr1" period={period} /> : null}
    />
  );

  if (settings.isError) {
    return <ApiErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('gst:what')} />;
  }
  if (settings.isPending || period === null || readiness.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (readiness.isError) {
    return <ApiErrorState error={readiness.error} onRetry={() => void readiness.refetch()} what={t('gst:what')} />;
  }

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
            <GstReturnStatusBar returnType="gstr1" period={period} />
            <GstDriftBanner returnType="gstr1" period={period} />
            {errorCount > 0 ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-warning bg-warning-subtle p-3 text-sm text-warning"
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                  {t('gst:gstr1.banner.problems', { count: errorCount })}
                </span>
                <Button size="sm" variant="outline" onClick={() => setChecklistOpen(true)}>
                  {t('gst:gstr1.banner.review')}
                </Button>
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <div className="overflow-x-auto pb-1">
                <SegmentedControl
                  aria-label={t('gst:gstr1.sectionsLabel')}
                  className="flex-nowrap"
                  options={tabOptions}
                  value={section}
                  onValueChange={(next) =>
                    setParams(
                      (current) => {
                        const out = new URLSearchParams(current);
                        out.set('section', next);
                        return out;
                      },
                      { replace: true },
                    )
                  }
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-text-muted">{t(`gst:gstr1.section.${section}.help`)}</p>
                <Button variant="ghost" size="sm" onClick={() => setExcludedOpen(true)}>
                  {t('gst:gstr1.excludedLink')}
                  {excludedCount > 0 ? <span className="tabular-nums">({excludedCount})</span> : null}
                </Button>
              </div>
            </div>

            {sectionTotals && !NO_TOTALS_BAR.has(section) ? (
              <dl className="grid grid-cols-2 gap-3 rounded-md border border-border bg-surface p-3 sm:grid-cols-3 lg:grid-cols-6">
                <Stat label={t('gst:gstr1.col.taxable')} value={formatMoney(sectionTotals.taxable)} />
                <Stat label={t('gst:gstr1.col.igst')} value={formatMoney(sectionTotals.igst)} />
                <Stat label={t('gst:gstr1.col.cgst')} value={formatMoney(sectionTotals.cgst)} />
                <Stat label={t('gst:gstr1.col.sgst')} value={formatMoney(sectionTotals.sgst)} />
                <Stat label={t('gst:gstr1.col.cess')} value={formatMoney(sectionTotals.cess)} />
                <Stat label={t('gst:gstr1.col.invoiceValue')} value={formatMoney(sectionTotals.invoiceValue)} />
              </dl>
            ) : null}

            {isHsn && summary.data?.rulesUsed.hsnSplit ? <HsnSplitToggle value={hsnSplit} onChange={setHsnSplit} /> : null}

            {SEARCHABLE.has(section) ? (
              <SearchInput value={searchInput} onChange={setSearchInput} placeholder={t('gst:gstr1.search')} aria-label={t('gst:gstr1.search')} className="md:w-80" />
            ) : null}

            {sectionQuery.isError ? (
              <ApiErrorState error={sectionQuery.error} onRetry={() => void sectionQuery.refetch()} what={t('gst:what')} />
            ) : (
              <>
                <Gstr1SectionTable
                  data={sectionQuery.data?.section === section ? sectionQuery.data : undefined}
                  loading={sectionQuery.isPending || sectionQuery.data?.section !== section}
                  periodLabel={periodLabel}
                  hsnSplit={hsnSplit}
                />
                {!isHsn && sectionQuery.data && sectionQuery.data.total > pageSize ? (
                  <Pagination
                    page={page}
                    pageSize={pageSize}
                    total={sectionQuery.data.total}
                    totalPages={Math.max(1, Math.ceil(sectionQuery.data.total / pageSize))}
                    onPageChange={setPage}
                    onPageSizeChange={setPageSize}
                  />
                ) : null}
              </>
            )}
          </div>
        </FadeIn>
      )}

      <Drawer open={checklistOpen} onOpenChange={setChecklistOpen} title={t('gst:readiness.title')} description={t('gst:readiness.description')} size="lg">
        {readiness.data ? <GstReadinessChecklist readiness={readiness.data} /> : null}
      </Drawer>
      <ExcludedDocumentsDrawer open={excludedOpen} onOpenChange={setExcludedOpen} readiness={readiness.data} />
    </div>
  );
}
