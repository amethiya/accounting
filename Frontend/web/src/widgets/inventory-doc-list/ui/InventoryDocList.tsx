import type { InventoryDocSummary } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useGodownOptions } from '../../../entities/godown/index.js';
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
import { usePickedOptions } from '../../../shared/hooks/usePickedOptions.js';
import { enumLabel, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { tablePages } from '../../../shared/lib/tablePages.js';
import { Button, DataTable, EmptyState, ReportErrorState, rowChangedClass, rowSettledClass } from '../../../shared/ui/index.js';
import type { FilterField } from '../../../shared/ui/index.js';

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
  const godowns = useGodownOptions();
  const multiGodown = summary.data?.multiGodown === true;

  const status = parseDocStatus(params.filters['status']);
  const dateFrom = parseDocDate(params.filters['dateFrom']);
  const dateTo = parseDocDate(params.filters['dateTo']);
  const godownId = parseDocId(params.filters['godownId']);
  const itemId = parseDocId(params.filters['itemId']);
  // The picked item's label is held here; after a reload the URL still filters but the label reads generically.
  const items = usePickedOptions<StockItemOption>((id) => ({ id, name: t('inventory:docs.list.filter.itemActive'), code: null, unit: '' }));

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
  const hasFilters = Boolean(status || dateFrom || dateTo || godownId || itemId || params.search);
  const rows = query.data?.data ?? [];

  const filterFields: FilterField[] = [
    {
      type: 'select',
      name: 'status',
      label: t('inventory:docs.list.filter.status'),
      placeholder: t('inventory:docs.list.filter.allStatuses'),
      options: INVENTORY_DOC_STATUSES.map((v) => ({ value: v, label: enumLabel(t, 'inventoryDocStatus', v) })),
    },
    {
      type: 'select',
      name: 'godownId',
      hidden: !multiGodown,
      label: t('inventory:docs.list.chip.godown'),
      placeholder: t('inventory:godown.all'),
      options: (godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name })),
    },
    { type: 'daterange', label: t('inventory:docs.list.filter.dates'), from: 'dateFrom', to: 'dateTo' },
    {
      type: 'custom',
      name: 'itemId',
      label: t('inventory:docs.list.filter.item'),
      format: (id) => items.find(id)?.name ?? '',
      render: ({ value, onChange }) => (
        <StockItemCombobox
          value={items.find(value)}
          onChange={(item) => {
            items.remember(item);
            onChange(item?.id ?? null);
          }}
          placeholder={t('inventory:docs.list.filter.item')}
          aria-label={t('inventory:docs.list.filter.item')}
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">{t(`inventory:docs.list.description.${kind}`)}</p>

      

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
        error={
          query.error ? (
            <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:docs.list.what')} />
          ) : undefined
        }
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('inventory:docs.list.searchPlaceholder') }}
        filters={{ fields: filterFields, values: params.filters, onApply: params.setFilters, onClear: params.clearFilters }}
        resultCount={query.data ? t('inventory:docs.list.resultCount', { count: query.data.total }) : undefined}
        pagination={tablePages(query.data, params)}
      />
    </div>
  );
}
