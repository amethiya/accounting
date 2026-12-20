import type { InventoryDocSummary } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { GodownSelect } from '../../../entities/godown/index.js';
import {
  INVENTORY_DOC_FILTER_KEYS,
  INVENTORY_DOC_SORT_KEYS,
  INVENTORY_DOC_STATUSES,
  InventoryDocStatusBadge,
  inventoryDocPath,
  parseDocDate,
  parseDocId,
  parseDocStatus,
  useInventoryDocList,
} from '../../../entities/inventory-doc/index.js';
import { StockItemCombobox } from '../../../entities/item/index.js';
import type { StockItemOption } from '../../../entities/item/index.js';
import { ReviewStateBadge } from '../../../entities/review-item/index.js';
import { useInventorySummary } from '../../../entities/stock/index.js';
import type { InventoryDocKind } from '../../../shared/api/inventory.js';
import { useListQueryParams } from '../../../shared/hooks/useListQueryParams.js';
import { enumLabel, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import {
  Button,
  DataTable,
  EmptyState,
  FadeIn,
  FilterBar,
  Input,
  Pagination,
  ReportErrorState,
  Select,
  rowChangedClass,
  rowSettledClass,
} from '../../../shared/ui/index.js';
import type { FilterChip } from '../../../shared/ui/index.js';

const ALL = 'all';

export interface InventoryDocListProps {
  kind: InventoryDocKind;
}

/**
 * The transfers or adjustments list (T-1208 D2): number (or "Draft"), date, From to To or line count, status,
 * review state and who created it. Filters (status, date range, godown, item, search), sort and paging all live in
 * the URL; a document saved a moment ago flashes once when the user comes back to the list (D6).
 */
export function InventoryDocList({ kind }: InventoryDocListProps) {
  const { t } = useInventoryTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useListQueryParams({ allowedSortKeys: INVENTORY_DOC_SORT_KEYS, filterKeys: INVENTORY_DOC_FILTER_KEYS });
  const summary = useInventorySummary();
  const multiGodown = summary.data?.multiGodown === true;

  const status = parseDocStatus(params.filters['status']);
  const dateFrom = parseDocDate(params.filters['dateFrom']);
  const dateTo = parseDocDate(params.filters['dateTo']);
  const godownId = parseDocId(params.filters['godownId']);
  const itemId = parseDocId(params.filters['itemId']);
  // The picked item's label is held here; after a reload the URL still filters but the label reads generically.
  const [pickedItem, setPickedItem] = useState<StockItemOption | null>(null);
  const itemValue: StockItemOption | null = itemId ? (pickedItem?.id === itemId ? pickedItem : { id: itemId, name: t('inventory:docs.list.filter.itemActive'), code: null, unit: '' }) : null;

  const query = useInventoryDocList(kind, {
    page: params.page,
    pageSize: params.pageSize,
    ...(status ? { status } : {}),
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
    ...(godownId ? { godownId } : {}),
    ...(itemId ? { itemId } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort ? { sort: params.sort.key as 'date' | 'number', order: params.sort.dir } : {}),
  });

  const changedId = (location.state as { changedId?: string } | null)?.changedId ?? null;
  const [flash, setFlash] = useState<'changed' | 'settled' | null>(changedId ? 'changed' : null);
  useEffect(() => {
    if (!changedId) return;
    setFlash('changed');
    const frame = requestAnimationFrame(() => setFlash('settled'));
    return () => cancelAnimationFrame(frame);
  }, [changedId]);

  const columns = useMemo<ColumnDef<InventoryDocSummary, unknown>[]>(() => {
    const cols: ColumnDef<InventoryDocSummary, unknown>[] = [
      {
        id: 'number',
        header: t('inventory:docs.list.col.number'),
        accessorFn: (row) => row.number ?? '',
        cell: ({ row }) =>
          row.original.number ? (
            <span className="font-medium tabular-nums">{row.original.number}</span>
          ) : (
            <span className="text-text-muted">{t('inventory:docs.list.draft')}</span>
          ),
        meta: { sortKey: 'number', mobile: 'title' },
      },
      {
        id: 'date',
        header: t('inventory:docs.list.col.date'),
        accessorFn: (row) => row.date,
        cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.date)}</span>,
        meta: { sortKey: 'date', kind: 'date', mobile: 'subtitle' },
      },
      kind === 'transfer'
        ? {
            id: 'route',
            header: t('inventory:docs.list.col.route'),
            accessorFn: (row) => `${row.fromGodown?.name ?? ''} ${row.toGodown?.name ?? ''}`,
            cell: ({ row }) => `${row.original.fromGodown?.name ?? '—'} → ${row.original.toGodown?.name ?? '—'}`,
            meta: { mobile: 'detail' },
          }
        : {
            id: 'lineCount',
            header: t('inventory:docs.list.col.lines'),
            accessorFn: (row) => row.lineCount,
            cell: ({ row }) => <span className="tabular-nums">{row.original.lineCount}</span>,
            meta: { align: 'right', kind: 'number', mobile: 'detail' },
          },
      {
        id: 'status',
        header: t('inventory:docs.list.col.status'),
        accessorFn: (row) => row.status,
        cell: ({ row }) => <InventoryDocStatusBadge status={row.original.status} />,
        meta: { kind: 'status', mobile: 'detail' },
      },
      {
        id: 'review',
        header: t('inventory:docs.list.col.review'),
        accessorFn: (row) => row.review?.state ?? '',
        cell: ({ row }) => (row.original.review ? <ReviewStateBadge state={row.original.review.state as never} /> : '—'),
        meta: { mobile: 'detail' },
      },
      {
        id: 'createdBy',
        header: t('inventory:docs.list.col.createdBy'),
        accessorFn: (row) => row.createdBy.name,
        meta: { mobile: 'hidden' },
      },
    ];
    return cols;
  }, [kind, t]);

  const statusOptions = [
    { value: ALL, label: t('inventory:docs.list.filter.allStatuses') },
    ...INVENTORY_DOC_STATUSES.map((v) => ({ value: v, label: enumLabel(t, 'inventoryDocStatus', v) })),
  ];
  const hasFilters = Boolean(status || dateFrom || dateTo || godownId || itemId || params.search);
  const rows = query.data?.data ?? [];

  const chips: FilterChip[] = [];
  if (status) chips.push({ key: 'status', label: enumLabel(t, 'inventoryDocStatus', status), onRemove: () => params.setFilter('status', null) });
  if (dateFrom) chips.push({ key: 'from', label: t('inventory:docs.list.chip.from', { date: formatDate(dateFrom) }), onRemove: () => params.setFilter('dateFrom', null) });
  if (dateTo) chips.push({ key: 'to', label: t('inventory:docs.list.chip.to', { date: formatDate(dateTo) }), onRemove: () => params.setFilter('dateTo', null) });
  if (godownId) chips.push({ key: 'godown', label: t('inventory:docs.list.chip.godown'), onRemove: () => params.setFilter('godownId', null) });
  if (itemId) chips.push({ key: 'item', label: t('inventory:docs.list.chip.item', { name: itemValue?.name ?? '' }), onRemove: () => params.setFilter('itemId', null) });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">{t(`inventory:docs.list.description.${kind}`)}</p>

      <FilterBar
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('inventory:docs.list.searchPlaceholder') }}
        chips={chips}
        onClearAll={params.clearFilters}
        {...(query.data ? { resultCount: t('inventory:docs.list.resultCount', { count: query.data.total }) } : {})}
      >
        <Select
          aria-label={t('inventory:docs.list.filter.status')}
          options={statusOptions}
          value={status ?? ALL}
          onValueChange={(v) => params.setFilter('status', v === ALL ? null : v)}
          className="w-full md:w-40"
        />
        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label={t('inventory:docs.list.filter.from')}
            value={dateFrom ?? ''}
            onChange={(e) => params.setFilter('dateFrom', e.target.value || null)}
            className="w-full md:w-40"
          />
          <span aria-hidden="true" className="text-text-muted">
            –
          </span>
          <Input
            type="date"
            aria-label={t('inventory:docs.list.filter.to')}
            value={dateTo ?? ''}
            onChange={(e) => params.setFilter('dateTo', e.target.value || null)}
            className="w-full md:w-40"
          />
        </div>
        {multiGodown ? <GodownSelect value={godownId} onChange={(id) => params.setFilter('godownId', id ?? null)} className="w-full md:w-44" /> : null}
        <StockItemCombobox
          value={itemValue}
          onChange={(item) => {
            setPickedItem(item);
            params.setFilter('itemId', item?.id ?? null);
          }}
          placeholder={t('inventory:docs.list.filter.item')}
          aria-label={t('inventory:docs.list.filter.item')}
          className="w-full md:w-56"
        />
      </FilterBar>

      {query.error ? (
        <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:docs.list.what')} />
      ) : (
        <FadeIn className="flex flex-col gap-3">
          <DataTable
            columns={columns}
            tableId={`inventory.${kind}s`}
            columnChooser
            data={rows}
            loading={query.isLoading}
            sort={params.sort}
            onSortChange={params.setSort}
            getRowId={(row) => row.id}
            onRowClick={(row) => void navigate(inventoryDocPath(kind, row.id))}
            rowClassName={(row) => (row.id === changedId && flash ? (flash === 'changed' ? rowChangedClass : rowSettledClass) : undefined)}
            emptyState={
              <EmptyState
                variant={hasFilters ? 'search' : 'page'}
                title={hasFilters ? t('inventory:docs.list.empty.noMatch') : t(`inventory:docs.list.empty.${kind}.title`)}
                description={hasFilters ? t('inventory:docs.list.empty.noMatchBody') : t(`inventory:docs.list.empty.${kind}.body`)}
                action={
                  hasFilters ? (
                    <Button type="button" variant="secondary" onClick={params.clearFilters}>
                      {t('common:actions.clearFilters')}
                    </Button>
                  ) : undefined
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
