import { itemType as itemTypeEnum } from '@books/shared';
import { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { itemDescriptionItems, itemTypeOptions, useItemColumns } from '../../entities/item/index.js';
import type { ItemRow } from '../../entities/item/index.js';
import { itemGroupOptions, useItemGroups } from '../../entities/item-group/index.js';
import { useMasterList } from '../../entities/master/index.js';
import { buildTaxRateIndex, resolveTaxRateLabel, useAllTaxRates } from '../../entities/tax-rate/index.js';
import { ItemForm } from '../../features/upsert-item/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { useAppTranslation, useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { Alert, Button, Can } from '../../shared/ui/index.js';
import type { FilterField } from '../../shared/ui/index.js';
import { MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersListView } from '../../widgets/masters-list/index.js';

const SORT_KEYS = ['name', 'code', 'createdAt'] as const;
const FILTER_KEYS = ['itemType', 'taxRateId', 'groupId', 'categoryId'] as const;
/** A Store User holds the inventory keys, not the masters ones, and saves items through `/inventory/items` (T-1207 D7). */
const CREATE_PERMISSIONS = ['masters.create', 'inventory.create'] as const;
const EDIT_PERMISSIONS = ['masters.edit', 'inventory.edit'] as const;

/** `GET /masters/items` (T-0311 WP-E2). Resolves each row's `taxRateId` to a "GST rate" label client-side via `useAllTaxRates` — the item response only carries the id. */
export function ItemsPage() {
  const { t } = useMastersTranslation();
  const { t: tInventory } = useAppTranslation('inventory');
  const inInventory = useLocation().pathname.startsWith('/inventory/');
  const listParams = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: FILTER_KEYS });
  const { panel, openCreate, openEdit, closePanel } = usePanelParam();
  const { taxRates, truncated } = useAllTaxRates();
  const taxRateIndex = useMemo(() => buildTaxRateIndex(taxRates), [taxRates]);
  const resolveLabel = useMemo(() => (id: string | null) => resolveTaxRateLabel(id, taxRateIndex), [taxRateIndex]);

  const groups = useItemGroups();
  const groupOptions = itemGroupOptions(groups, 'group', listParams.filters.groupId);
  const categoryOptions = itemGroupOptions(groups, 'category', listParams.filters.categoryId);

  const itemTypeFilterResult = itemTypeEnum.safeParse(listParams.filters.itemType);
  const query = {
    page: listParams.page,
    pageSize: listParams.pageSize,
    search: listParams.search || undefined,
    sort: listParams.sort ? `${listParams.sort.key}:${listParams.sort.dir}` : undefined,
    status: listParams.status,
    itemType: itemTypeFilterResult.success ? itemTypeFilterResult.data : undefined,
    taxRateId: listParams.filters.taxRateId,
    groupId: listParams.filters.groupId,
    categoryId: listParams.filters.categoryId,
  };

  const list = useMasterList('items', query);
  const allColumns = useItemColumns();
  // A rate the server did not send (`ratesVisible`, T-1209) is not a column at all, never a column of dashes (T-1207 D7).
  // Fail-closed: with no rows yet, neither rate group is shown.
  const ratesVisible = list.data?.data[0]?.ratesVisible;
  const usesGroups = groupOptions.length > 0;
  const columns = useMemo(
    () =>
      allColumns.filter((column) => {
        if (column.id === 'group') return usesGroups;
        if (column.id === 'saleRate') return ratesVisible?.sale === true;
        if (column.id === 'purchaseRate') return ratesVisible?.cost === true;
        return true;
      }),
    [allColumns, ratesVisible, usesGroups],
  );
  const rows = useMemo<ItemRow[]>(
    () => (list.data?.data ?? []).map((item) => ({ ...item, taxRateLabel: resolveLabel(item.taxRateId) })),
    [list.data, resolveLabel],
  );

  const filterFields: FilterField[] = [
    {
      type: 'select',
      name: 'itemType',
      label: t('masters:item.list.filter.type'),
      placeholder: t('masters:common.filter.all'),
      options: itemTypeOptions(t),
    },
    {
      type: 'combobox',
      name: 'taxRateId',
      label: t('masters:item.list.filter.taxRate'),
      placeholder: t('masters:item.list.filter.allTaxRates'),
      options: taxRates.filter((rate) => rate.status === 'active').map((rate) => ({ value: rate.id, label: rate.name })),
    },
    ...(groupOptions.length > 0
      ? [{ type: 'combobox', name: 'groupId', label: t('masters:item.list.filter.group'), placeholder: t('masters:item.list.filter.allGroups'), options: groupOptions } satisfies FilterField]
      : []),
    ...(categoryOptions.length > 0
      ? [{ type: 'combobox', name: 'categoryId', label: t('masters:item.list.filter.category'), placeholder: t('masters:item.list.filter.allCategories'), options: categoryOptions } satisfies FilterField]
      : []),
  ];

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
        list={list}
        params={listParams}
        filterFields={filterFields}
        onRowClick={(row) => openEdit(row.id)}
        title={t('masters:common.pages.items.title')}
        description={t('masters:common.pages.items.description')}
        framed={inInventory}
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
