import { itemType as itemTypeEnum } from '@books/shared';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { itemDescriptionItems, itemTypeOptions, useItemColumns } from '../../entities/item/index.js';
import type { ItemRow } from '../../entities/item/index.js';
import { useMasterList } from '../../entities/master/index.js';
import { buildTaxRateIndex, resolveTaxRateLabel, useAllTaxRates } from '../../entities/tax-rate/index.js';
import { ItemForm } from '../../features/upsert-item/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { useAppTranslation, useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { Alert, Button, Can, Combobox, SegmentedControl } from '../../shared/ui/index.js';
import { MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersListView } from '../../widgets/masters-list/index.js';

const SORT_KEYS = ['name', 'code', 'createdAt'] as const;
const FILTER_KEYS = ['itemType', 'taxRateId'] as const;
/** A Store User holds the inventory keys, not the masters ones, and saves items through `/inventory/items` (T-1207 D7). */
const CREATE_PERMISSIONS = ['masters.create', 'inventory.create'] as const;
const EDIT_PERMISSIONS = ['masters.edit', 'inventory.edit'] as const;

/** `GET /masters/items` (T-0311 WP-E2). Resolves each row's `taxRateId` to a "GST rate" label client-side via `useAllTaxRates` — the item response only carries the id. */
export function ItemsPage() {
  const { t } = useMastersTranslation();
  const { t: tInventory } = useAppTranslation('inventory');
  const listParams = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: FILTER_KEYS });
  const { panel, openCreate, openEdit, closePanel } = usePanelParam();
  const { taxRates, truncated } = useAllTaxRates();
  const taxRateIndex = useMemo(() => buildTaxRateIndex(taxRates), [taxRates]);
  const resolveLabel = useMemo(() => (id: string | null) => resolveTaxRateLabel(id, taxRateIndex), [taxRateIndex]);

  const itemTypeFilterOptions = useMemo(
    () => [{ value: '', label: t('masters:common.filter.all') }, ...itemTypeOptions(t)],
    [t],
  );
  const itemTypeFilterResult = itemTypeEnum.safeParse(listParams.filters.itemType);
  const query = {
    page: listParams.page,
    pageSize: listParams.pageSize,
    search: listParams.search || undefined,
    sort: listParams.sort ? `${listParams.sort.key}:${listParams.sort.dir}` : undefined,
    status: listParams.status,
    itemType: itemTypeFilterResult.success ? itemTypeFilterResult.data : undefined,
    taxRateId: listParams.filters.taxRateId,
  };

  const list = useMasterList('items', query);
  const allColumns = useItemColumns();
  // A rate the server did not send (`ratesVisible`, T-1209) is not a column at all, never a column of dashes (T-1207 D7).
  // Fail-closed: with no rows yet, neither rate group is shown.
  const ratesVisible = list.data?.data[0]?.ratesVisible;
  const columns = useMemo(
    () =>
      allColumns.filter((column) => {
        if (column.id === 'saleRate') return ratesVisible?.sale === true;
        if (column.id === 'purchaseRate') return ratesVisible?.cost === true;
        return true;
      }),
    [allColumns, ratesVisible],
  );
  const rows = useMemo<ItemRow[]>(
    () => (list.data?.data ?? []).map((item) => ({ ...item, taxRateLabel: resolveLabel(item.taxRateId) })),
    [list.data, resolveLabel],
  );
  const hasActiveFilters =
    listParams.search !== '' ||
    listParams.status !== 'all' ||
    Boolean(listParams.filters.itemType) ||
    Boolean(listParams.filters.taxRateId);

  const taxRateFilterOptions = useMemo(
    () => taxRates.filter((t) => t.status === 'active').map((t) => ({ value: t.id, label: t.name })),
    [taxRates],
  );

  return (
    <>
      {truncated ? (
        <Alert
          tone="info"
          title={t('masters:taxRate.list.truncated.title')}
          description={t('masters:taxRate.list.truncated.body')}
          className="mb-4"
        />
      ) : null}
      <MastersListView<ItemRow>
        tableId="masters.items"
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
          <>
            <SegmentedControl
              aria-label={t('masters:item.list.filter.type')}
              options={itemTypeFilterOptions}
              value={listParams.filters.itemType ?? ''}
              onValueChange={(v) => listParams.setFilter('itemType', v || null)}
            />
            <Combobox
              aria-label={t('masters:item.list.filter.taxRate')}
              placeholder={t('masters:item.list.filter.allTaxRates')}
              clearable
              options={taxRateFilterOptions}
              value={listParams.filters.taxRateId ?? null}
              onValueChange={(v) => listParams.setFilter('taxRateId', v)}
              className="w-full sm:w-48"
            />
          </>
        }
        hasActiveFilters={hasActiveFilters}
        onClearFilters={listParams.clearFilters}
        onRowClick={(row) => openEdit(row.id)}
        title={t('masters:common.pages.items.title')}
        description={t('masters:common.pages.items.description')}
        newLabel={t('masters:item.action.new')}
        onNew={openCreate}
        createPermissions={CREATE_PERMISSIONS}
        emptyTitle={t('masters:item.list.empty.title')}
        searchPlaceholder={t('masters:item.list.searchPlaceholder')}
        resourceLabelPlural={t('masters:item.list.resourcePlural')}
      />
      <MasterDetailPanel
        resource="items"
        panel={panel}
        onClose={closePanel}
        titles={{
          view: t('masters:item.form.title'),
          create: t('masters:item.form.titleCreate'),
          edit: t('masters:item.form.titleEdit'),
        }}
        getDisplayLabel={(row) => row.name}
        size="lg"
        identifiers={(row) => [row.code, row.hsnCode]}
        createPermissions={CREATE_PERMISSIONS}
        editPermissions={EDIT_PERMISSIONS}
        extraActions={(row) =>
          row.itemType === 'goods' ? (
            <Can permission="inventory.view">
              <Button asChild variant="secondary">
                <Link to={`/inventory/stock/${row.id}`}>{tInventory('item.viewStock')}</Link>
              </Button>
            </Can>
          ) : null
        }
        descriptionItems={(row) => itemDescriptionItems(row, resolveLabel, t)}
        renderForm={({ mode, row, onSaved, onCancel }) => (
          <ItemForm mode={mode} {...withDefined('item', row)} onSaved={onSaved} onCancel={onCancel} />
        )}
      />
    </>
  );
}
