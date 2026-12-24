import { GSTIN_SHAPE_RE, ITC_MATCH_STATUSES, isPeriodAllowed } from '@books/shared';
import type { Gst2bUploadView, ItcMatchStatus } from '@books/shared';
import { FileInput, History } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import {
  GstNotRegistered,
  GstPeriodPicker,
  convertPeriod,
  defaultPeriod,
  formatGstPeriod,
  periodKind,
  useGst2bUploads,
  useGstReadiness,
  useGstSettings,
  useItcMatch,
  useItcMatchSummary,
} from '../../entities/gst/index.js';
import { MakeDraftBills } from '../../features/make-draft-bills/index.js';
import { UploadGstr2bDialog, UploadGstr2bPanel } from '../../features/upload-gstr2b/index.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { htmlLang, useGstTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { ApiErrorState, Button, FadeIn, Input, PageHeader, Pagination, SearchInput, Skeleton, toast } from '../../shared/ui/index.js';
import { Gstr2bUploadHistory } from '../../widgets/gstr2b-upload-history/index.js';
import { ITC_TILE_STATUSES, ItcMatchTable, ItcSummaryStrip } from '../../widgets/itc-match-table/index.js';
import type { ItcTileKey } from '../../widgets/itc-match-table/index.js';

const PAGE_SIZE_DEFAULT = 50;

/** The month in the address; a quarter or a bad value falls back to a month (GSTR-2B is monthly, T-1913 D2). */
function monthFromUrl(raw: string | null, today: string): string {
  if (raw !== null && isPeriodAllowed(raw, today)) return periodKind(raw) === 'month' ? raw : convertPeriod(raw, 'month', today);
  return defaultPeriod('monthly', today);
}

/**
 * `/gst/gstr2b?period=YYYY-MM` (T-1913): upload the GSTR-2B downloaded from the GST portal, see which bills suppliers reported,
 * which differ, which are missing from 2B and which 2B entries have no bill in the books, and resolve each with one click.
 */
export function Gstr2bPage() {
  const { t, i18n } = useGstTranslation();
  const [params, setParams] = useSearchParams();
  const today = todayIso();
  const raw = params.get('period');
  const period = monthFromUrl(raw, today);
  const settings = useGstSettings();
  const readiness = useGstReadiness(period);
  const registered = readiness.data?.registered === true;
  const language = htmlLang(i18n.language);
  const periodLabel = formatGstPeriod(period, language);

  const setPeriod = useCallback(
    (next: string, replace = false) => {
      setParams(
        (current) => {
          const out = new URLSearchParams(current);
          out.set('period', next);
          return out;
        },
        { replace },
      );
    },
    [setParams],
  );
  useEffect(() => {
    if (raw !== period) setPeriod(period, true);
  }, [raw, period, setPeriod]);

  const [active, setActive] = useState<ReadonlySet<ItcTileKey>>(new Set());
  const [gstinInput, setGstinInput] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_DEFAULT);
  const [historyOpen, setHistoryOpen] = useState(false);

  const gstin = gstinInput.trim().toUpperCase();
  const gstinValid = GSTIN_SHAPE_RE.test(gstin);
  const statuses = useMemo(() => {
    const out: ItcMatchStatus[] = [];
    for (const key of active) for (const s of ITC_TILE_STATUSES[key]) if (!out.includes(s)) out.push(s);
    return ITC_MATCH_STATUSES.filter((s) => out.includes(s));
  }, [active]);
  const filter = {
    ...(statuses.length > 0 ? { status: statuses } : {}),
    ...(gstinValid ? { supplierGstin: gstin } : {}),
    ...(debouncedSearch.length >= 2 ? { search: debouncedSearch } : {}),
    page,
    pageSize,
  };

  useEffect(() => {
    setPage(1);
  }, [period, statuses, gstin, debouncedSearch, pageSize]);
  // `?tile=missing` (from the GSTR-3B "not claimed" panel, T-1914 D2) opens the page filtered to that tile.
  const tileParam = params.get('tile');
  useEffect(() => {
    setActive(tileParam !== null && tileParam in ITC_TILE_STATUSES ? new Set<ItcTileKey>([tileParam as ItcTileKey]) : new Set());
    setGstinInput('');
    setSearchInput('');
  }, [period, tileParam]);

  const summary = useItcMatchSummary(period, registered);
  const uploads = useGst2bUploads(period, registered);
  const hasActive = summary.data?.upload != null;
  // The match list answers 409 GST_2B_NOT_UPLOADED without an active upload (T-1906), so it is read only once one exists.
  const list = useItcMatch(period, filter, registered && hasActive);

  // After a reload the upload that was still being read, or that failed, is picked up again so the user sees where it stands.
  const resume = hasActive
    ? undefined
    : (uploads.data?.data ?? []).find((u) => u.discardedAt === null && (u.status === 'queued' || u.status === 'processing' || u.status === 'failed'));

  const onReady = useCallback(
    (upload: Gst2bUploadView) => {
      if (upload.period && upload.period !== period) {
        setPeriod(upload.period);
        toast({ tone: 'info', title: t('gst:itc.toast.switched', { period: formatGstPeriod(upload.period, language) }) });
      } else {
        toast({ tone: 'success', title: t('gst:itc.toast.uploaded') });
      }
    },
    [period, setPeriod, t, language],
  );

  function toggle(key: ItcTileKey) {
    setActive((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const header = (
    <PageHeader
      icon={FileInput}
      title={t('gst:itc.page.title')}
      description={t('gst:itc.page.description')}
      breadcrumbs={
        <Link to={`/gst?period=${period}`} className="text-sm text-primary underline underline-offset-2">
          {t('gst:settings.back')}
        </Link>
      }
      primaryAction={registered ? <UploadGstr2bDialog onReady={onReady} /> : null}
      secondaryActions={
        registered ? (
          <Button type="button" variant="outline" onClick={() => setHistoryOpen(true)}>
            <History aria-hidden="true" className="size-4" />
            {t('gst:itc.history.button')}
          </Button>
        ) : null
      }
    />
  );

  if (settings.isError) return <ApiErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('gst:what')} />;
  if (settings.isPending || readiness.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (readiness.isError) return <ApiErrorState error={readiness.error} onRetry={() => void readiness.refetch()} what={t('gst:what')} />;

  const total = list.data?.total ?? 0;

  return (
    <div className="flex flex-col gap-6">
      {header}
      <div className="flex flex-col gap-2">
        <GstPeriodPicker value={period} onChange={(next) => setPeriod(next)} monthsOnly />
        <p className="text-sm text-text-muted" aria-live="polite">
          {t('gst:period.showing', { period: periodLabel })}
          {hasActive && summary.data?.upload ? ` · ${t('gst:itc.uploadedFile', { name: summary.data.upload.fileName })}` : ''}
        </p>
      </div>

      {!registered ? (
        <GstNotRegistered />
      ) : (
        <FadeIn>
          <div className="flex flex-col gap-6">
            {!hasActive ? (
              <section className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4 sm:p-6" aria-labelledby="gstr2b-steps">
                <div>
                  <h2 id="gstr2b-steps" className="text-base font-semibold text-text">
                    {t('gst:itc.steps.title', { period: periodLabel })}
                  </h2>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-text-muted">
                    <li>{t('gst:itc.steps.one')}</li>
                    <li>{t('gst:itc.steps.two')}</li>
                  </ol>
                </div>
                {summary.isPending || uploads.isPending ? <Skeleton className="h-40 w-full" /> : <UploadGstr2bPanel resumeUpload={resume} onReady={onReady} />}
              </section>
            ) : (
              <ItcSummaryStrip summary={summary.data} loading={summary.isPending} active={active} onToggle={toggle} />
            )}

            {summary.isError ? <ApiErrorState error={summary.error} onRetry={() => void summary.refetch()} what={t('gst:itc.what')} /> : null}

            {hasActive ? <MakeDraftBills key={period} period={period} periodLabel={periodLabel} waiting={summary.data?.counts.portal_only ?? 0} /> : null}

            {hasActive ? (
            <section className="flex flex-col gap-3" aria-labelledby="gstr2b-table">
              <h2 id="gstr2b-table" className="text-base font-semibold text-text">
                {t('gst:itc.table.title')}
              </h2>
              <div className="flex flex-col gap-2 md:flex-row md:items-center">
                <SearchInput value={searchInput} onChange={setSearchInput} placeholder={t('gst:itc.filter.search')} aria-label={t('gst:itc.filter.search')} className="md:w-80" />
                <div className="flex flex-col gap-1">
                  <Input
                    value={gstinInput}
                    onChange={(e) => setGstinInput(e.target.value)}
                    placeholder={t('gst:itc.filter.gstin')}
                    aria-label={t('gst:itc.filter.gstin')}
                    aria-invalid={gstin.length > 0 && !gstinValid}
                    maxLength={15}
                    className="md:w-64"
                  />
                  {gstin.length > 0 && !gstinValid ? <span className="text-xs text-text-muted">{t('gst:itc.filter.gstinHint')}</span> : null}
                </div>
                {active.size > 0 || gstinValid || debouncedSearch.length >= 2 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setActive(new Set());
                      setGstinInput('');
                      setSearchInput('');
                    }}
                  >
                    {t('gst:itc.filter.clear')}
                  </Button>
                ) : null}
              </div>
              {list.isError ? (
                <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('gst:itc.what')} />
              ) : (
                <>
                  <ItcMatchTable rows={list.data?.data} loading={list.isPending} period={period} periodLabel={periodLabel} />
                  {total > pageSize ? (
                    <Pagination
                      page={page}
                      pageSize={pageSize}
                      total={total}
                      totalPages={Math.max(1, Math.ceil(total / pageSize))}
                      onPageChange={setPage}
                      onPageSizeChange={setPageSize}
                    />
                  ) : null}
                </>
              )}
            </section>
            ) : null}
          </div>
        </FadeIn>
      )}

      <Gstr2bUploadHistory open={historyOpen} onOpenChange={setHistoryOpen} period={period} periodLabel={periodLabel} />
    </div>
  );
}
