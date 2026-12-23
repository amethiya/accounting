import { PRACTICE_GST_STATUS_FILTERS, isPeriodAllowed } from '@books/shared';
import type { PracticeGstStatusFilter, PracticeGstStatusResponse, PracticeGstStatusRow } from '@books/shared';
import { BadgeIndianRupee, Briefcase, CheckCheck, CircleSlash, Clock, Hourglass, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { GstPeriodPicker, defaultPeriod, formatGstPeriod, periodKind, periodRoute, usePracticeGstStatus } from '../../entities/gst/index.js';
import { useFirmId } from '../../entities/review-queue/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { htmlLang, translateApiError, useGstTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import {
  ApiErrorState,
  Button,
  EmptyState,
  FilterBar,
  PageContainer,
  PageHeader,
  Pagination,
  Select,
  StatCard,
  cn,
  toast,
} from '../../shared/ui/index.js';
import type { StatCardTone } from '../../shared/ui/index.js';
import { PracticeGstTable } from '../../widgets/practice-gst-table/index.js';
import type { PracticeGstTarget } from '../../widgets/practice-gst-table/index.js';

type Summary = PracticeGstStatusResponse['summary'];

/** Each tile filters the list to exactly the clients it counts. */
const TILES: { key: keyof Summary; filter: PracticeGstStatusFilter | null; icon: LucideIcon }[] = [
  { key: 'overdue', filter: 'overdue', icon: Clock },
  { key: 'pending', filter: 'unfiled', icon: Hourglass },
  { key: 'gstr1Filed', filter: 'gstr1_filed', icon: CheckCheck },
  { key: 'gstr3bFiled', filter: 'gstr3b_filed', icon: CheckCheck },
  { key: 'notRegistered', filter: 'not_registered', icon: CircleSlash },
  { key: 'clients', filter: null, icon: Users },
];
const FILTER_ORDER: PracticeGstStatusFilter[] = ['overdue', 'unfiled', 'pending', 'prepared', 'filed', 'gstr1_filed', 'gstr3b_filed', 'not_registered'];
const GST_TONE: Record<string, StatCardTone> = { overdue: 'danger', pending: 'warning', gstr1Filed: 'success', gstr3bFiled: 'success', notRegistered: 'info', clients: 'primary' };
const ALL = 'all';

const TARGET_PATH: Record<Exclude<PracticeGstTarget, 'home'>, string> = { gst: '/gst', gstr1: '/gst/gstr1', gstr3b: '/gst/gstr3b' };

function statusOf(raw: string | undefined): PracticeGstStatusFilter | null {
  return PRACTICE_GST_STATUS_FILTERS.find((x) => x === raw) ?? null;
}

/**
 * `/practice/gst?period=` (T-1915): who has filed GSTR-1 and GSTR-3B for a month, and who is late, across every client the
 * caller can reach. Month, filter, search and page live in the URL. Filing itself happens on the GST portal.
 */
export function PracticeGstPage() {
  const { t, i18n } = useGstTranslation();
  const firmId = useFirmId();
  const { switchToCompany, status: contextStatus } = useActingContext();
  const [searchParams] = useSearchParams();
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: ['status'], defaultPageSize: 50 });
  const [openingId, setOpeningId] = useState<string | null>(null);
  const today = todayIso();
  const language = htmlLang(i18n.language);

  const rawPeriod = searchParams.get('period');
  const period = rawPeriod !== null && periodKind(rawPeriod) === 'month' && isPeriodAllowed(rawPeriod, today) ? rawPeriod : defaultPeriod('monthly', today);
  const status = statusOf(params.filters.status);
  const query = usePracticeGstStatus(firmId, {
    period,
    page: params.page,
    pageSize: Math.min(params.pageSize, 100),
    ...(status ? { status } : {}),
    ...(params.search ? { search: params.search } : {}),
  });

  if (firmId === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <EmptyState icon={Briefcase} title={t('gst:practice.noFirm.title')} description={t('gst:practice.noFirm.body')} />
      </div>
    );
  }

  async function open(row: PracticeGstStatusRow, target: PracticeGstTarget) {
    if (openingId !== null) return;
    setOpeningId(row.company.id);
    try {
      // A quarter that has not ended yet cannot be opened; the client's GST page then picks its own default.
      const landing = target === 'home' ? undefined : isPeriodAllowed(row.period, today) ? periodRoute(TARGET_PATH[target], row.period) : TARGET_PATH[target];
      await switchToCompany(row.company.id, landing);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setOpeningId(null);
    }
  }

  const setStatus = (next: PracticeGstStatusFilter | null) => params.setFilter('status', next);
  const summary = query.data?.summary;
  const rows = query.data?.data ?? [];
  const filtering = status !== null || params.search !== '';
  const refining = query.isPlaceholderData;

  const emptyState = filtering ? (
    <EmptyState
      variant="search"
      title={t('gst:practice.empty.filtered')}
      action={
        <Button type="button" variant="outline" onClick={params.clearFilters}>
          {t('common:actions.clearFilters')}
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={Users}
      title={t('gst:practice.empty.title')}
      description={t('gst:practice.empty.description')}
      action={
        <Button asChild>
          <Link to="/practice/clients">{t('gst:practice.empty.action')}</Link>
        </Button>
      }
    />
  );

  return (
    <PageContainer width="wide">
      <PageHeader title={t('gst:practice.title')} description={t('gst:practice.description')} icon={BadgeIndianRupee} />

      <div className="flex flex-col gap-2">
        <GstPeriodPicker value={period} onChange={(next) => params.setFilter('period', next)} monthsOnly />
        <p className="text-sm text-text-muted" aria-live="polite">
          {t('gst:practice.showing', { period: formatGstPeriod(period, language) })}
        </p>
      </div>

      {query.isError && !query.data ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:practice.what')} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {TILES.map(({ key, filter, icon }) => {
              const active = filter !== null && status === filter;
              return (
                <StatCard
                  key={key}
                  label={t(`gst:practice.tile.${key}`)}
                  icon={icon}
                  tone={GST_TONE[key]}
                  value={summary ? summary[key] : '—'}
                  loading={!summary}
                  onClick={() => setStatus(active ? null : filter)}
                  className={active ? 'ring-2 ring-primary' : ''}
                />
              );
            })}
          </div>

          <FilterBar
            search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('gst:practice.search') }}
            chips={status ? [{ key: 'status', label: t(`gst:practice.filter.${status}`), onRemove: () => setStatus(null) }] : []}
            onClearAll={params.clearFilters}
            resultCount={query.data ? t('gst:practice.results', { count: query.data.total }) : undefined}
          >
            <div className="w-full md:w-60">
              <Select
                aria-label={t('gst:practice.filterLabel')}
                value={status ?? ALL}
                onValueChange={(next) => setStatus(statusOf(next))}
                options={[{ value: ALL, label: t('gst:practice.filter.all') }, ...FILTER_ORDER.map((value) => ({ value, label: t(`gst:practice.filter.${value}`) }))]}
              />
            </div>
          </FilterBar>

          <div
            className={cn('overflow-hidden rounded-lg border border-border bg-surface shadow-card transition-opacity duration-fast ease-standard', refining && 'opacity-60')}
            aria-busy={refining}
          >
            <PracticeGstTable
              rows={rows}
              loading={query.isPending}
              busy={openingId !== null || contextStatus === 'syncing'}
              openingId={openingId}
              onOpen={(row, target) => void open(row, target)}
              emptyState={emptyState}
            />
          </div>
          {rows.length > 0 && query.data ? (
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              total={query.data.total}
              totalPages={query.data.totalPages}
              onPageChange={params.setPage}
              onPageSizeChange={params.setPageSize}
            />
          ) : null}
        </>
      )}
    </PageContainer>
  );
}
