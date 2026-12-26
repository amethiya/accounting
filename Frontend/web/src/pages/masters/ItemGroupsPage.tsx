import { itemGroupKind } from '@books/shared';
import type { ItemGroupResponse } from '@books/shared';

import { useItemGroupColumns } from '../../entities/item-group/index.js';
import { useMasterList } from '../../entities/master/index.js';
import { ItemGroupForm } from '../../features/upsert-item-group/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { BOOKKEEPER, MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersListView } from '../../widgets/masters-list/index.js';

const SORT_KEYS = ['name', 'createdAt'] as const;

/** `/masters/item-groups` (T-6601): the groups and categories items are sorted by. */
export function ItemGroupsPage() {
  const { t } = useMastersTranslation();
  const listParams = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: ['kind'] });
  const { panel, openCreate, openEdit, closePanel } = usePanelParam();
  const list = useMasterList('item-groups', {
    page: listParams.page,
    pageSize: listParams.pageSize,
    search: listParams.search || undefined,
    sort: listParams.sort ? `${listParams.sort.key}:${listParams.sort.dir}` : undefined,
    status: listParams.status,
    kind: itemGroupKind.safeParse(listParams.filters.kind).data,
  });
  const columns = useItemGroupColumns();

  return (
    <>
      <MastersListView<ItemGroupResponse>
        createPermissions={BOOKKEEPER}
        tableId="masters.itemGroups"
        columns={columns}
        rows={list.data?.data ?? []}
        getRowId={(row) => row.id}
        list={list}
        params={listParams}
        filterFields={[
          {
            type: 'select',
            name: 'kind',
            label: t('masters:itemGroup.field.kind.label'),
            placeholder: t('masters:common.filter.all'),
            options: itemGroupKind.options.map((value) => ({ value, label: t(`masters:itemGroup.kind.${value}`) })),
          },
        ]}
        onRowClick={(row) => openEdit(row.id)}
        title={t('masters:common.pages.itemGroups.title')}
        description={t('masters:common.pages.itemGroups.description')}
        newLabel={t('masters:itemGroup.action.new')}
        onNew={openCreate}
        emptyTitle={t('masters:itemGroup.list.empty.title')}
        searchPlaceholder={t('masters:itemGroup.list.searchPlaceholder')}
        resourceLabelPlural={t('masters:itemGroup.list.resourcePlural')}
      />
      <MasterDetailPanel
        resource="item-groups"
        panel={panel}
        onClose={closePanel}
        createPermissions={BOOKKEEPER}
        editPermissions={BOOKKEEPER}
        titles={{
          view: t('masters:itemGroup.form.title'),
          create: t('masters:itemGroup.form.titleCreate'),
          edit: t('masters:itemGroup.form.titleEdit'),
        }}
        getDisplayLabel={(row) => row.name}
        descriptionItems={(row) => [
          { label: t('masters:itemGroup.field.kind.label'), value: t(`masters:itemGroup.kind.${row.kind}`) },
          { label: t('masters:itemGroup.field.itemCount.label'), value: String(row.itemCount) },
        ]}
        renderForm={({ row, onSaved, onCancel }) => <ItemGroupForm {...withDefined('group', row)} onSaved={onSaved} onCancel={onCancel} />}
      />
    </>
  );
}
