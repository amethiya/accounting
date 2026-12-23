import { PORTAL_UPLOAD_KINDS, PORTAL_UPLOAD_STATUSES } from '@books/shared';
import type { PortalUploadCounts, PortalUploadListQuery, PortalUploadStatus } from '@books/shared';

import { isPeriod, recentPeriods } from '../../entities/customer-paper/index.js';
import type { UseListQueryParamsResult } from '../../shared/hooks/useListQueryParams.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatMonth } from '../../shared/lib/dates.js';
import { SegmentedControl } from '../../shared/ui/index.js';
import type { DataTableProps, FilterField } from '../../shared/ui/index.js';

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

export type PaperListSettings = Pick<DataTableProps<never>, 'search' | 'filters' | 'toolbarStart' | 'resultCount' | 'pagination'>;

export interface PaperListInput {
  params: UseListQueryParamsResult;
  query: Partial<PortalUploadListQuery>;
  usual: PortalUploadStatus | null;
  side: 'customer' | 'accountant';
  data: { counts: PortalUploadCounts; page: number; pageSize: number; total: number; totalPages: number } | undefined;
  searchPlaceholder: string;
  extraFields?: FilterField[];
}

/** The table settings every list of papers shares: search, state switch, type and month filters, and pages. All of it lives in the address bar. */
export function usePaperList({ params, query, usual, side, data, searchPlaceholder, extraFields = [] }: PaperListInput): PaperListSettings {
  const { t, i18n } = useAppTranslation('portal');
  const label = (status: PortalUploadStatus) => (data ? t('filter.withCount', { label: t(`status.${side}.${status}`), count: data.counts[status] }) : t(`status.${side}.${status}`));
  const months = recentPeriods();
  if (query.period && !months.includes(query.period)) months.push(query.period);
  const extra = Object.fromEntries(extraFields.flatMap((field) => ('name' in field ? [[field.name, params.filters[field.name]]] : [])));
  return {
    search: { value: params.searchInput, onChange: params.setSearchInput, placeholder: searchPlaceholder },
    filters: {
      fields: [
        ...extraFields,
        { type: 'select', name: 'kind', label: t('filter.kind'), placeholder: t('filter.allKinds'), options: PORTAL_UPLOAD_KINDS.map((value) => ({ value, label: t(`kind.${value}`) })) },
        { type: 'select', name: 'month', label: t('filter.month'), placeholder: t('filter.allMonths'), options: months.map((value) => ({ value, label: formatMonth(value, i18n.language) })) },
      ],
      values: { ...extra, kind: query.kind, month: query.period },
      onApply: params.setFilters,
    },
    toolbarStart: (
      <SegmentedControl
        aria-label={t('filter.status')}
        value={query.status ?? ALL}
        onValueChange={(value) => params.setFilter('show', value === (usual ?? ALL) ? null : value)}
        options={[...PORTAL_UPLOAD_STATUSES.map((value) => ({ value, label: label(value) })), { value: ALL, label: t('filter.all') }]}
      />
    ),
    resultCount: data ? t('papers.count', { count: data.total }) : undefined,
    pagination: {
      enabled: data !== undefined && data.total > 0,
      page: data?.page ?? 1,
      pageSize: data?.pageSize ?? params.pageSize,
      total: data?.total ?? 0,
      totalPages: data?.totalPages ?? 1,
      onPageChange: params.setPage,
      onPageSizeChange: params.setPageSize,
    },
  };
}
