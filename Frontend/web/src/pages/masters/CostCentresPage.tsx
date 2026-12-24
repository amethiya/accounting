import type { CostCentreResponse } from '@books/shared';

import { useCostCentreColumns } from '../../entities/cost-centre/index.js';
import { useMasterList } from '../../entities/master/index.js';
import { CostCentreForm } from '../../features/upsert-cost-centre/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { BOOKKEEPER, MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersListView } from '../../widgets/masters-list/index.js';

const SORT_KEYS = ['name', 'createdAt'] as const;

/** `/masters/cost-centres` (M21): the branches, departments or projects that entries can be tagged with. */
export function CostCentresPage() {
  const { t } = useMastersTranslation();
  const listParams = useListQueryParams({ allowedSortKeys: SORT_KEYS });
  const { panel, openCreate, openEdit, closePanel } = usePanelParam();
  const list = useMasterList('cost-centres', {
    page: listParams.page,
    pageSize: listParams.pageSize,
    search: listParams.search || undefined,
    sort: listParams.sort ? `${listParams.sort.key}:${listParams.sort.dir}` : undefined,
    status: listParams.status,
  });
  const columns = useCostCentreColumns();

  return (
    <>
      <MastersListView<CostCentreResponse>
        createPermissions={BOOKKEEPER}
        tableId="masters.costCentres"
        columns={columns}
        rows={list.data?.data ?? []}
        getRowId={(row) => row.id}
        list={list}
        params={listParams}
        onRowClick={(row) => openEdit(row.id)}
        title={t('masters:common.pages.costCentres.title')}
        description={t('masters:common.pages.costCentres.description')}
        newLabel={t('masters:costCentre.action.new')}
        onNew={openCreate}
        emptyTitle={t('masters:costCentre.list.empty.title')}
        searchPlaceholder={t('masters:costCentre.list.searchPlaceholder')}
        resourceLabelPlural={t('masters:costCentre.list.resourcePlural')}
      />
      <MasterDetailPanel
        resource="cost-centres"
        panel={panel}
        onClose={closePanel}
        createPermissions={BOOKKEEPER}
        editPermissions={BOOKKEEPER}
        titles={{
          view: t('masters:costCentre.form.title'),
          create: t('masters:costCentre.form.titleCreate'),
          edit: t('masters:costCentre.form.titleEdit'),
        }}
        getDisplayLabel={(row) => row.name}
        descriptionItems={(row) => [{ label: t('masters:costCentre.field.code.label'), value: row.code ?? '—' }]}
        renderForm={({ row, onSaved, onCancel }) => <CostCentreForm {...withDefined('costCentre', row)} onSaved={onSaved} onCancel={onCancel} />}
      />
    </>
  );
}
