import { PORTAL_UPLOAD_KINDS, PORTAL_UPLOAD_STATUSES } from '@books/shared';
import type { PortalUploadCounts, PortalUploadKind, PortalUploadListQuery, PortalUploadStatus } from '@books/shared';
import type { ReactNode } from 'react';

import { isPeriod, recentPeriods } from '../../entities/customer-paper/index.js';
import type { UseListQueryParamsResult } from '../../shared/hooks/useListQueryParams.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatMonth } from '../../shared/lib/dates.js';
import { FilterBar, SegmentedControl, Select } from '../../shared/ui/index.js';
import type { FilterChip } from '../../shared/ui/index.js';

export const PAPER_FILTER_KEYS = ['show', 'kind', 'month'] as const;
const ALL = 'all';

/** The list request for what the address bar says. `usual` is the state shown when none is chosen. */
export function paperQueryOf(params: UseListQueryParamsResult, usual: PortalUploadStatus | null): Partial<PortalUploadListQuery> {
  const show = params.filters['show'];
  const status = show === ALL ? null : (PORTAL_UPLOAD_STATUSES.find((s) => s === show) ?? usual);
  const kind = PORTAL_UPLOAD_KINDS.find((k) => k === params.filters['kind']);
  const period = params.filters['month'];
  return {
    page: params.page,
    pageSize: Math.min(params.pageSize, 100),
    ...(status ? { status } : {}),
    ...(kind ? { kind } : {}),
    ...(isPeriod(period) ? { period } : {}),
    ...(params.search ? { search: params.search } : {}),
  };
}

export interface PaperFiltersProps {
  params: UseListQueryParamsResult;
  query: Partial<PortalUploadListQuery>;
  usual: PortalUploadStatus | null;
  side: 'customer' | 'accountant';
  counts: PortalUploadCounts | undefined;
  searchPlaceholder: string;
  resultCount: ReactNode;
  extraChips?: FilterChip[];
}

/** State, kind, month and search, all kept in the address bar. */
export function PaperFilters({ params, query, usual, side, counts, searchPlaceholder, resultCount, extraChips = [] }: PaperFiltersProps) {
  const { t, i18n } = useAppTranslation('portal');
  const label = (status: PortalUploadStatus) => (counts ? t('filter.withCount', { label: t(`status.${side}.${status}`), count: counts[status] }) : t(`status.${side}.${status}`));
  const months = recentPeriods();
  if (query.period && !months.includes(query.period)) months.push(query.period);
  return (
    <FilterBar
      search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: searchPlaceholder }}
      quick={
        <SegmentedControl
          aria-label={t('filter.status')}
          value={query.status ?? ALL}
          onValueChange={(value) => params.setFilter('show', value === (usual ?? ALL) ? null : value)}
          options={[...PORTAL_UPLOAD_STATUSES.map((value) => ({ value, label: label(value) })), { value: ALL, label: t('filter.all') }]}
        />
      }
      chips={[
        ...extraChips,
        ...(query.kind ? [{ key: 'kind', label: t(`kind.${query.kind}`), onRemove: () => params.setFilter('kind', null) }] : []),
        ...(query.period ? [{ key: 'month', label: formatMonth(query.period, i18n.language), onRemove: () => params.setFilter('month', null) }] : []),
      ]}
      onClearAll={params.clearFilters}
      resultCount={resultCount}
    >
      <div className="w-full md:w-48">
        <Select
          aria-label={t('filter.kind')}
          value={query.kind ?? ALL}
          onValueChange={(value) => params.setFilter('kind', value === ALL ? null : value)}
          options={[{ value: ALL, label: t('filter.allKinds') }, ...PORTAL_UPLOAD_KINDS.map((value: PortalUploadKind) => ({ value, label: t(`kind.${value}`) }))]}
        />
      </div>
      <div className="w-full md:w-48">
        <Select
          aria-label={t('filter.month')}
          value={query.period ?? ALL}
          onValueChange={(value) => params.setFilter('month', value === ALL ? null : value)}
          options={[{ value: ALL, label: t('filter.allMonths') }, ...months.map((value) => ({ value, label: formatMonth(value, i18n.language) }))]}
        />
      </div>
    </FilterBar>
  );
}
