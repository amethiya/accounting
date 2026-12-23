import type { TaxRateResponse } from '@books/shared';

import { useMasterList } from '../../entities/master/index.js';
import { taxRateDescriptionItems, useTaxRateColumns } from '../../entities/tax-rate/index.js';
import { TaxRateForm } from '../../features/upsert-tax-rate/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { BOOKKEEPER, MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersListView } from '../../widgets/masters-list/index.js';

const SORT_KEYS = ['name', 'rate'] as const;

/** `GET /masters/tax-rates` (T-0311 WP-E2). No resource-specific filters. */
export function TaxRatesPage() {
  const { t } = useMastersTranslation();
  const listParams = useListQueryParams({ allowedSortKeys: SORT_KEYS });
  const { panel, openCreate, openEdit, closePanel } = usePanelParam();

  const query = {
    page: listParams.page,
    pageSize: listParams.pageSize,
    search: listParams.search || undefined,
    sort: listParams.sort ? `${listParams.sort.key}:${listParams.sort.dir}` : undefined,
    status: listParams.status,
  };

  const list = useMasterList('tax-rates', query);
  const columns = useTaxRateColumns();

  return (
    <>
      <MastersListView<TaxRateResponse>
        createPermissions={BOOKKEEPER}
        tableId="masters.taxRates"
        columns={columns}
        rows={list.data?.data ?? []}
        getRowId={(row) => row.id}
        list={list}
        params={listParams}
        onRowClick={(row) => openEdit(row.id)}
        title={t('masters:common.pages.taxRates.title')}
        description={t('masters:common.pages.taxRates.description')}
        newLabel={t('masters:taxRate.action.new')}
        onNew={openCreate}
        emptyTitle={t('masters:taxRate.list.empty.title')}
        searchPlaceholder={t('masters:taxRate.list.searchPlaceholder')}
        resourceLabelPlural={t('masters:taxRate.list.resourcePlural')}
      />
      <MasterDetailPanel
        resource="tax-rates"
        panel={panel}
        onClose={closePanel}
        createPermissions={BOOKKEEPER}
        editPermissions={BOOKKEEPER}
        titles={{
          view: t('masters:taxRate.form.title'),
          create: t('masters:taxRate.form.titleCreate'),
          edit: t('masters:taxRate.form.titleEdit'),
        }}
        getDisplayLabel={(row) => row.name}
        descriptionItems={(row) => taxRateDescriptionItems(row, t)}
        renderForm={({ mode, row, onSaved, onCancel }) => (
          <TaxRateForm mode={mode} {...withDefined('taxRate', row)} onSaved={onSaved} onCancel={onCancel} />
        )}
      />
    </>
  );
}
