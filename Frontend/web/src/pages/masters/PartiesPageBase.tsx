import type { PartyResponse, PartyType } from '@books/shared';

import { useMasterList } from '../../entities/master/index.js';
import { partyDescriptionItems, usePartyColumns } from '../../entities/party/index.js';
import { PartyForm } from '../../features/upsert-party/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersListView } from '../../widgets/masters-list/index.js';

const SORT_KEYS = ['name', 'createdAt'] as const;

export interface PartiesPageBaseProps {
  partyType: Extract<PartyType, 'customer' | 'supplier'>;
}

/**
 * Shared implementation behind `CustomersPage`/`SuppliersPage` — both are
 * `GET /masters/parties?type=…` filtered views of the same resource
 * (T-0311 WP-E1's Routes table), so they share every bit of wiring except
 * the `type` filter and copy.
 */
export function PartiesPageBase({ partyType }: PartiesPageBaseProps) {
  const { t } = useMastersTranslation();
  const listParams = useListQueryParams({ allowedSortKeys: SORT_KEYS });
  const { panel, openCreate, openEdit, closePanel } = usePanelParam();

  const query = {
    page: listParams.page,
    pageSize: listParams.pageSize,
    search: listParams.search || undefined,
    sort: listParams.sort ? `${listParams.sort.key}:${listParams.sort.dir}` : undefined,
    status: listParams.status,
    type: partyType,
  };

  const list = useMasterList('parties', query);
  const columns = usePartyColumns({ showCreditLimit: partyType === 'customer' });
  const hasActiveFilters = listParams.search !== '' || listParams.status !== 'all';

  return (
    <>
      <MastersListView<PartyResponse>
        tableId={partyType === 'customer' ? 'masters.customers' : 'masters.suppliers'}
        columns={columns}
        rows={list.data?.data ?? []}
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
        hasActiveFilters={hasActiveFilters}
        onClearFilters={listParams.clearFilters}
        onRowClick={(row) => openEdit(row.id)}
        title={t(partyType === 'customer' ? 'masters:common.pages.customers.title' : 'masters:common.pages.suppliers.title')}
        description={t(partyType === 'customer' ? 'masters:common.pages.customers.description' : 'masters:common.pages.suppliers.description')}
        newLabel={t('masters:party.action.new', { context: partyType })}
        onNew={openCreate}
        emptyTitle={t('masters:party.list.empty.title', { context: partyType })}
        searchPlaceholder={t('masters:party.list.searchPlaceholder', { context: partyType })}
        resourceLabelPlural={t('masters:party.list.resourcePlural', { context: partyType })}
      />
      <MasterDetailPanel
        resource="parties"
        panel={panel}
        onClose={closePanel}
        titles={{
          view: t('masters:party.form.title', { context: partyType }),
          create: t('masters:party.form.titleCreate', { context: partyType }),
          edit: t('masters:party.form.titleEdit', { context: partyType }),
        }}
        getDisplayLabel={(row) => row.name}
        size="lg"
        identifiers={(row) => [row.gstin, row.pan]}
        descriptionItems={(row) => partyDescriptionItems(row, t)}
        renderForm={({ mode, row, onSaved, onCancel }) => (
          <PartyForm mode={mode} {...withDefined('party', row)} defaultPartyType={partyType} onSaved={onSaved} onCancel={onCancel} />
        )}
      />
    </>
  );
}
