import type { VoucherSummaryView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';


import { ReviewStateBadge } from '../../entities/review-item/index.js';
import { MANUAL_TYPES, useVoucherColumns, useVoucherList } from '../../entities/voucher/index.js';
import { isManualType } from '../../entities/voucher/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { enumLabel, useReviewTranslation } from '../../shared/i18n/index.js';
import { formatDate, isIsoDate } from '../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../shared/lib/money.js';
import {
  Button,
  Can,
  DataTable,
  EmptyState,
  FadeIn,
  FilterBar,
  Input,
  Pagination,
  ReportErrorState,
  SegmentedControl,
  Select,
  rowChangedClass,
  rowSettledClass,
} from '../../shared/ui/index.js';
import type { FilterChip } from '../../shared/ui/index.js';

const SORT_KEYS = ['date', 'number', 'createdAt'] as const;
const FILTER_KEYS = ['tab', 'type', 'dateFrom', 'dateTo', 'returned'] as const;
const TABS = ['posted', 'draft', 'voided'] as const;
type Tab = (typeof TABS)[number];
const ALL = 'all';

/** `/accounting/vouchers` (T-0805): posted, draft and voided vouchers with filters, server paging in the URL, and the "New voucher" menu. */
export function VouchersPage() {
  const { t } = useReviewTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: FILTER_KEYS });
  const baseColumns = useVoucherColumns();
  // The Review column sits after Status (T-1005 D7); a voucher never submitted shows a dash.
  const columns = useMemo<ColumnDef<VoucherSummaryView, unknown>[]>(() => {
    const review: ColumnDef<VoucherSummaryView, unknown> = {
      id: 'review',
      header: t('review:page.column'),
      accessorFn: (row) => row.review?.state ?? '',
      cell: ({ row }) => (row.original.review ? <ReviewStateBadge state={row.original.review.state} /> : '—'),
      meta: { mobile: 'detail' },
    };
    const at = baseColumns.findIndex((c) => c.id === 'status');
    return at < 0 ? [...baseColumns, review] : [...baseColumns.slice(0, at + 1), review, ...baseColumns.slice(at + 1)];
  }, [baseColumns, t]);

  const tab: Tab = (TABS as readonly string[]).includes(params.filters.tab ?? '') ? (params.filters.tab as Tab) : 'posted';
  const type = isManualType(params.filters.type) || params.filters.type === 'sales' || params.filters.type === 'purchase' ? params.filters.type : undefined;
  const dateFrom = isIsoDate(params.filters.dateFrom) ? params.filters.dateFrom : undefined;
  const dateTo = isIsoDate(params.filters.dateTo) ? params.filters.dateTo : undefined;

  const query = useVoucherList({
    status: tab,
    page: params.page,
    pageSize: params.pageSize,
    ...(type ? { type } : {}),
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort ? { sort: `${params.sort.key}:${params.sort.dir}` } : {}),
  });

  // A voucher saved a moment ago flashes once in the list when the user comes back to it.
  const changedId = (location.state as { changedId?: string } | null)?.changedId ?? null;
  const [flash, setFlash] = useState<'changed' | 'settled' | null>(changedId ? 'changed' : null);
  useEffect(() => {
    if (!changedId) return;
    setFlash('changed');
    const frame = requestAnimationFrame(() => setFlash('settled'));
    return () => cancelAnimationFrame(frame);
  }, [changedId]);

  const typeOptions = [
    { value: ALL, label: t('accounting:list.filter.allTypes') },
    ...[...MANUAL_TYPES, 'sales' as const, 'purchase' as const].map((v) => ({ value: v, label: enumLabel(t, 'voucherType', v) })),
  ];
  const tabOptions = TABS.map((v) => ({ value: v, label: t(`accounting:list.tab.${v}`) }));
  // "Returned only" narrows the drafts on this page to those the reviewer sent back (the list has no server filter for it).
  const returnedOnly = tab === 'draft' && params.filters.returned === '1';
  const hasFilters = Boolean(type || dateFrom || dateTo || params.search || returnedOnly);
  const rows = (query.data?.data ?? []).filter((v) => !returnedOnly || v.review?.state === 'returned');

  const chips: FilterChip[] = [];
  if (type) chips.push({ key: 'type', label: `${t('accounting:list.filter.type')}: ${enumLabel(t, 'voucherType', type)}`, onRemove: () => params.setFilter('type', null) });
  if (dateFrom) chips.push({ key: 'from', label: `${t('accounting:list.filter.from')}: ${formatDate(dateFrom)}`, onRemove: () => params.setFilter('dateFrom', null) });
  if (dateTo) chips.push({ key: 'to', label: `${t('accounting:list.filter.to')}: ${formatDate(dateTo)}`, onRemove: () => params.setFilter('dateTo', null) });
  if (returnedOnly) chips.push({ key: 'returned', label: t('review:page.filterReturned'), onRemove: () => params.setFilter('returned', null) });

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        aria-label={t('accounting:list.tab.label')}
        options={tabOptions}
        value={tab}
        onValueChange={(v) => {
          params.setFilter('tab', v === 'posted' ? null : v);
          if (v !== 'draft') params.setFilter('returned', null);
        }}
        className="self-start"
      />

      <FilterBar
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('accounting:list.searchPlaceholder') }}
        chips={chips}
        onClearAll={params.clearFilters}
        resultCount={query.data ? t('accounting:list.resultCount', { count: query.data.total }) : undefined}
      >
        <Select
          aria-label={t('accounting:list.filter.type')}
          options={typeOptions}
          value={type ?? ALL}
          onValueChange={(v) => params.setFilter('type', v === ALL ? null : v)}
          className="w-full md:w-44"
        />
        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label={t('accounting:list.filter.from')}
            value={dateFrom ?? ''}
            onChange={(e) => params.setFilter('dateFrom', e.target.value || null)}
            className="w-full md:w-40"
          />
          <span aria-hidden="true" className="text-text-muted">
            –
          </span>
          <Input
            type="date"
            aria-label={t('accounting:list.filter.to')}
            value={dateTo ?? ''}
            onChange={(e) => params.setFilter('dateTo', e.target.value || null)}
            className="w-full md:w-40"
          />
        </div>
        {tab === 'draft' ? (
          <Button
            type="button"
            variant={returnedOnly ? 'primary' : 'outline'}
            aria-pressed={returnedOnly}
            onClick={() => params.setFilter('returned', returnedOnly ? null : '1')}
          >
            {t('review:page.filterReturned')}
          </Button>
        ) : null}
      </FilterBar>

      {query.error ? (
        <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('accounting:list.what')} />
      ) : (
        <FadeIn className="flex flex-col gap-3">
          <DataTable
            columns={columns}
            data={rows}
            loading={query.isLoading}
            sort={params.sort}
            onSortChange={params.setSort}
            getRowId={(row) => row.id}
            tableId="accounting.vouchers"
            columnChooser
            {...(rows.length > 0 ? { totals: { label: t('accounting:list.pageTotal'), cells: { amount: formatMoney(sumMoney(rows.map((r) => r.amount))) } } } : {})}
            onRowClick={(row) => void navigate(`/accounting/vouchers/${row.id}`)}
            rowClassName={(row) => (row.id === changedId && flash ? (flash === 'changed' ? rowChangedClass : rowSettledClass) : undefined)}
            emptyState={
              <EmptyState
                variant={hasFilters ? 'search' : 'page'}
                title={hasFilters ? t('accounting:list.empty.noMatch') : t(`accounting:list.empty.${tab}`)}
                description={hasFilters ? t('accounting:list.empty.noMatchBody') : t('accounting:list.empty.body')}
                action={
                  hasFilters ? (
                    <Button type="button" variant="secondary" onClick={params.clearFilters}>
                      {t('common:actions.clearFilters')}
                    </Button>
                  ) : (
                    <Can permission="accounting.create">
                      <Button asChild variant="secondary">
                        <Link to="/accounting/vouchers/new?type=journal">{t('accounting:list.emptyAction')}</Link>
                      </Button>
                    </Can>
                  )
                }
              />
            }
          />
          {query.data ? (
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              total={query.data.total}
              totalPages={query.data.totalPages}
              onPageChange={params.setPage}
              onPageSizeChange={params.setPageSize}
            />
          ) : null}
        </FadeIn>
      )}
    </div>
  );
}
