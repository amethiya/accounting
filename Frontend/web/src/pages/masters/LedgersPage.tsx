import { useMemo } from 'react';

import { ledgerDescriptionItems, useLedgerColumns } from '../../entities/ledger/index.js';
import type { LedgerRow } from '../../entities/ledger/index.js';
import { buildLedgerGroupIndex, ledgerGroupPath, useAllLedgerGroups } from '../../entities/ledger-group/index.js';
import { useMasterList } from '../../entities/master/index.js';
import { LedgerForm } from '../../features/upsert-ledger/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { Combobox } from '../../shared/ui/index.js';
import { MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersListView } from '../../widgets/masters-list/index.js';

const SORT_KEYS = ['name', 'code', 'createdAt'] as const;
const FILTER_KEYS = ['groupId'] as const;

/** `GET /masters/ledgers` (T-0311 WP-E1). Resolves each row's `groupId` to a full path client-side via `useAllLedgerGroups` — the ledger response only carries the id. */
export function LedgersPage() {
  const { t } = useMastersTranslation();
  const listParams = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: FILTER_KEYS });
  const { panel, openCreate, openEdit, closePanel } = usePanelParam();
  const { groups } = useAllLedgerGroups();
  const groupIndex = useMemo(() => buildLedgerGroupIndex(groups), [groups]);
  const resolveGroupPath = useMemo(() => (groupId: string) => ledgerGroupPath(groupId, groupIndex), [groupIndex]);

  const query = {
    page: listParams.page,
    pageSize: listParams.pageSize,
    search: listParams.search || undefined,
    sort: listParams.sort ? `${listParams.sort.key}:${listParams.sort.dir}` : undefined,
    status: listParams.status,
    groupId: listParams.filters.groupId,
  };

  const list = useMasterList('ledgers', query);
  const columns = useLedgerColumns();
  // Baked into the row data, not looked up inside the column's accessorFn — see `LedgerRow`'s doc comment
  // (DataTable/TanStack Table caches a row's computed values against the `data` reference, not `columns`).
  const rows = useMemo<LedgerRow[]>(
    () => (list.data?.data ?? []).map((ledger) => ({ ...ledger, groupPath: resolveGroupPath(ledger.groupId) })),
    [list.data, resolveGroupPath],
  );
  const hasActiveFilters = listParams.search !== '' || listParams.status !== 'all' || Boolean(listParams.filters.groupId);

  const groupFilterOptions = useMemo(
    () =>
      groups
        .filter((g) => g.status === 'active')
        .map((g) => ({ value: g.id, label: resolveGroupPath(g.id) || g.name })),
    [groups, resolveGroupPath],
  );

  return (
    <>
      <MastersListView<LedgerRow>
        tableId="masters.ledgers"
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => void list.refetch()}
        sort={listParams.sort}
        onSortChange={listParams.setSort}
        page={list.data?.page ?? listParams.page}
        pageSize={list.data?.pageSize ?? listParams.pageSize}
        total={list.data?.total ?? 0}
        totalPages={list.data?.totalPages ?? 1}
        onPageChange={listParams.setPage}
        onPageSizeChange={listParams.setPageSize}
        searchInput={listParams.searchInput}
        onSearchChange={listParams.setSearchInput}
        committedSearch={listParams.search}
        status={listParams.status}
        onStatusChange={listParams.setStatus}
        filters={
          <Combobox
            aria-label={t('masters:ledger.list.filter.group')}
            placeholder={t('masters:ledger.list.filter.allGroups')}
            clearable
            options={groupFilterOptions}
            value={listParams.filters.groupId ?? null}
            onValueChange={(v) => listParams.setFilter('groupId', v)}
            className="w-full sm:w-56"
          />
        }
        hasActiveFilters={hasActiveFilters}
        onClearFilters={listParams.clearFilters}
        onRowClick={(row) => openEdit(row.id)}
        title={t('masters:common.pages.ledgers.title')}
        description={t('masters:common.pages.ledgers.description')}
        newLabel={t('masters:ledger.action.new')}
        onNew={openCreate}
        emptyTitle={t('masters:ledger.list.empty.title')}
        searchPlaceholder={t('masters:ledger.list.searchPlaceholder')}
        resourceLabelPlural={t('masters:ledger.list.resourcePlural')}
      />
      <MasterDetailPanel
        resource="ledgers"
        panel={panel}
        onClose={closePanel}
        titles={{
          view: t('masters:ledger.form.title'),
          create: t('masters:ledger.form.titleCreate'),
          edit: t('masters:ledger.form.titleEdit'),
        }}
        getDisplayLabel={(row) => row.name}
        descriptionItems={(row) => ledgerDescriptionItems(row, resolveGroupPath, t)}
        renderForm={({ mode, row, onSaved, onCancel }) => (
          <LedgerForm mode={mode} {...withDefined('ledger', row)} onSaved={onSaved} onCancel={onCancel} />
        )}
      />
    </>
  );
}
