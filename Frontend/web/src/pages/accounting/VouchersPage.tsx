import type { VoucherSummaryView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { ReviewStateBadge } from '../../entities/review-item/index.js';
import { MANUAL_TYPES, useVoucherColumns, useVoucherList } from '../../entities/voucher/index.js';
import { isManualType } from '../../entities/voucher/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { enumLabel, useReviewTranslation } from '../../shared/i18n/index.js';
import { isIsoDate } from '../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../shared/lib/money.js';
import { tablePages } from '../../shared/lib/tablePages.js';
import { Button, Can, DataTable, EmptyState, ReportErrorState, rowChangedClass, rowSettledClass, SegmentedControl } from '../../shared/ui/index.js';
import type { FilterField } from '../../shared/ui/index.js';

const SORT_KEYS = ['date', 'number', 'createdAt'] as const;
const FILTER_KEYS = ['tab', 'type', 'dateFrom', 'dateTo', 'returned'] as const;
const TABS = ['posted', 'draft', 'voided'] as const;
type Tab = (typeof TABS)[number];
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
  const tabOptions = TABS.map((v) => ({ value: v, label: t(`accounting:list.tab.${v}`) }));
  // "Returned only" narrows the drafts on this page to those the reviewer sent back (the list has no server filter for it).
  const returnedOnly = tab === 'draft' && params.filters.returned === '1';
  const hasFilters = Boolean(type || dateFrom || dateTo || params.search || returnedOnly);
  const rows = (query.data?.data ?? []).filter((v) => !returnedOnly || v.review?.state === 'returned');

  const filterFields: FilterField[] = [
    {
      type: 'select',
      name: 'type',
      label: t('accounting:list.filter.type'),
      placeholder: t('accounting:list.filter.allTypes'),
      options: [...MANUAL_TYPES, 'sales' as const, 'purchase' as const].map((v) => ({ value: v, label: enumLabel(t, 'voucherType', v) })),
    },
    { type: 'daterange', label: t('accounting:list.filter.dates'), from: 'dateFrom', to: 'dateTo' },
    { type: 'checkbox', hidden: tab !== 'draft', name: 'returned', label: t('review:page.filterReturned'), on: '1' },
  ];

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

      

      <DataTable
        columns={columns}
        data={rows}
        loading={query.isLoading}
        sort={params.sort}
        onSortChange={params.setSort}
        getRowId={(row) => row.id}
        tableId="accounting.vouchers"
        columnChooser
        {...(rows.length > 0
          ? { totals: { label: t('accounting:list.pageTotal'), cells: { amount: formatMoney(sumMoney(rows.map((r) => r.amount))) } } }
          : {})}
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
        error={
          query.error ? (
            <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('accounting:list.what')} />
          ) : undefined
        }
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('accounting:list.searchPlaceholder') }}
        filters={{ fields: filterFields, values: params.filters, onApply: params.setFilters, onClear: params.clearFilters }}
        resultCount={query.data ? t('accounting:list.resultCount', { count: query.data.total }) : undefined}
        pagination={tablePages(query.data, params)}
      />
    </div>
  );
}
