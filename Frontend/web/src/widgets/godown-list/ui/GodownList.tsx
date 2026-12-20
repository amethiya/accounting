import type { GodownView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useEffect, useMemo } from 'react';

import { useGodownDetail, useGodownList } from '../../../entities/godown/index.js';
import { ChangeGodownStatusAction } from '../../../features/change-godown-status/index.js';
import { MakeDefaultGodownAction } from '../../../features/make-default-godown/index.js';
import { GodownForm } from '../../../features/upsert-godown/index.js';
import { useListQueryParams } from '../../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../../shared/hooks/usePanelParam.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import {
  ApiErrorState,
  Button,
  DataTable,
  Drawer,
  EmptyState,
  FilterBar,
  Pagination,
  SegmentedControl,
  Skeleton,
  StatusChip,
} from '../../../shared/ui/index.js';

const SORT_KEYS = ['name', 'code'] as const;

/**
 * The godown maintenance list (T-1207 D5): name, code, address, Default badge, status, and the
 * row actions (make default, activate/deactivate), each behind its own permission key. Create and
 * edit open in a Sheet driven by `?panel=` (URL state, like the masters screens).
 */
export function GodownList() {
  const { t } = useInventoryTranslation();
  const listParams = useListQueryParams({ allowedSortKeys: SORT_KEYS, defaultPageSize: 50 });
  const { panel, openCreate, openEdit, closePanel } = usePanelParam();
  const canCreate = usePermission('inventory.create');
  const canEdit = usePermission('inventory.edit');

  const query = useGodownList({
    page: listParams.page,
    pageSize: listParams.pageSize,
    search: listParams.search || undefined,
    status: listParams.status,
    sort: listParams.sort ? `${listParams.sort.key}:${listParams.sort.dir}` : undefined,
  });

  const editId = panel?.mode === 'edit' ? panel.id : null;
  const rows = query.data?.data ?? [];
  const rowForPanel = editId ? rows.find((g) => g.id === editId) : undefined;
  const detail = useGodownDetail(editId !== null && !rowForPanel ? editId : null);
  const editing: GodownView | undefined = rowForPanel ?? detail.data;

  // `?panel=new` without inventory.create is ignored and removed from the URL.
  useEffect(() => {
    if (panel?.mode === 'create' && !canCreate) closePanel();
  }, [panel, canCreate, closePanel]);
  // An edit link without inventory.edit is dropped too: the form would only fail.
  useEffect(() => {
    if (panel?.mode === 'edit' && !canEdit) closePanel();
  }, [panel, canEdit, closePanel]);

  const columns = useMemo<ColumnDef<GodownView, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('inventory:godown.field.name'),
        cell: ({ row }) => (
          <span className="flex items-center gap-2">
            <span className="font-medium">{row.original.name}</span>
            {row.original.isDefault ? <StatusChip tone="primary">{t('inventory:godown.defaultBadge')}</StatusChip> : null}
          </span>
        ),
        meta: { mobile: 'title', sortKey: 'name' },
      },
      {
        id: 'code',
        header: t('inventory:godown.field.code'),
        accessorFn: (row) => row.code ?? '—',
        meta: { mobile: 'subtitle', sortKey: 'code' },
      },
      {
        id: 'address',
        header: t('inventory:godown.field.address'),
        accessorFn: (row) => row.address ?? '—',
        meta: { mobile: 'detail' },
      },
      {
        id: 'status',
        header: t('inventory:godown.col.status'),
        cell: ({ row }) => (
          <StatusChip tone={statusTone('godown', row.original.status)}>{enumLabel(t, 'masterStatusValue', row.original.status)}</StatusChip>
        ),
        meta: { kind: 'status', mobile: 'detail' },
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">{t('inventory:godown.col.actions')}</span>,
        cell: ({ row }) => (
          // The row opens the editor on click; the action buttons must not.
          <span className="flex flex-wrap justify-end gap-2" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <MakeDefaultGodownAction
              id={row.original.id}
              name={row.original.name}
              isDefault={row.original.isDefault}
              status={row.original.status}
            />
            <ChangeGodownStatusAction id={row.original.id} name={row.original.name} status={row.original.status} />
          </span>
        ),
        meta: { align: 'right', mobile: 'detail' },
      },
    ],
    [t],
  );

  if (query.isError) {
    return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:godown.what')} />;
  }

  const hasFilters = listParams.search !== '' || listParams.status !== 'all';
  const sheetOpen = panel !== null && (panel.mode === 'create' ? canCreate : canEdit);

  const statusChips = listParams.status !== 'all'
    ? [{ key: 'status', label: enumLabel(t, 'masterStatusValue', listParams.status), onRemove: () => listParams.setStatus('all') }]
    : [];

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: listParams.searchInput, onChange: listParams.setSearchInput, placeholder: t('inventory:godown.searchPlaceholder') }}
        chips={statusChips}
        onClearAll={listParams.clearFilters}
        {...(query.data ? { resultCount: t('inventory:godown.resultCount', { count: query.data.total }) } : {})}
        actions={
          canCreate ? (
            <Button type="button" onClick={openCreate} className="shrink-0">
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('inventory:godown.new')}
            </Button>
          ) : undefined
        }
      >
        <SegmentedControl
          aria-label={t('inventory:godown.statusFilter')}
          options={[
            { value: 'all', label: t('masters:common.filter.all') },
            { value: 'active', label: enumLabel(t, 'masterStatusValue', 'active') },
            { value: 'inactive', label: enumLabel(t, 'masterStatusValue', 'inactive') },
          ]}
          value={listParams.status}
          onValueChange={(v) => listParams.setStatus(v as 'all' | 'active' | 'inactive')}
        />
      </FilterBar>

      <DataTable<GodownView>
        tableId="inventory.godowns"
        columnChooser
        columns={columns}
        data={rows}
        loading={query.isLoading}
        sort={listParams.sort}
        onSortChange={listParams.setSort}
        getRowId={(row) => row.id}
        {...(canEdit ? { onRowClick: (row: GodownView) => openEdit(row.id) } : {})}
        emptyState={
          hasFilters ? (
            <EmptyState
              variant="search"
              title={t('inventory:godown.noResults.title')}
              action={
                <Button variant="secondary" onClick={listParams.clearFilters}>
                  {t('common:actions.clearFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState title={t('inventory:godown.empty.title')} description={t('inventory:godown.empty.body')} />
          )
        }
      />

      {rows.length > 0 || query.isLoading ? (
        <Pagination
          page={query.data?.page ?? listParams.page}
          pageSize={query.data?.pageSize ?? listParams.pageSize}
          total={query.data?.total ?? 0}
          totalPages={query.data?.totalPages ?? 1}
          onPageChange={listParams.setPage}
          onPageSizeChange={listParams.setPageSize}
        />
      ) : null}

      <Drawer
        size="sm"
        open={sheetOpen}
        onOpenChange={(next) => {
          if (!next) closePanel();
        }}
        title={panel?.mode === 'create' ? t('inventory:godown.form.titleCreate') : t('inventory:godown.form.titleEdit')}
      >
        {panel?.mode === 'create' ? (
          <GodownForm mode="create" onSaved={closePanel} onCancel={closePanel} />
        ) : editing ? (
          <GodownForm mode="edit" godown={editing} onSaved={closePanel} onCancel={closePanel} />
        ) : (
          <div className="flex flex-col gap-3" aria-busy="true">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-full" />
          </div>
        )}
      </Drawer>
    </div>
  );
}
