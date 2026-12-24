import { hsnKind as hsnKindEnum } from '@books/shared';
import { useMemo } from 'react';

import { hsnCodeDescriptionItems, hsnKindOptions, useHsnCodeColumns } from '../../entities/hsn-code/index.js';
import type { HsnCodeRow } from '../../entities/hsn-code/index.js';
import { useMasterList } from '../../entities/master/index.js';
import { buildTaxRateIndex, resolveTaxRateLabel, useAllTaxRates } from '../../entities/tax-rate/index.js';
import { HsnCodeForm } from '../../features/upsert-hsn-code/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { Alert } from '../../shared/ui/index.js';
import type { FilterField } from '../../shared/ui/index.js';
import { BOOKKEEPER, MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersListView } from '../../widgets/masters-list/index.js';

const SORT_KEYS = ['code', 'createdAt'] as const;
const FILTER_KEYS = ['kind'] as const;

/** `GET /masters/hsn-codes` (T-0311 WP-E2). Resolves each row's `defaultTaxRateId` to a "GST rate" label client-side via `useAllTaxRates`. */
export function HsnCodesPage() {
  const { t } = useMastersTranslation();
  const listParams = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: FILTER_KEYS });
  const { panel, openCreate, openEdit, closePanel } = usePanelParam();
  const { taxRates, truncated } = useAllTaxRates();
  const taxRateIndex = useMemo(() => buildTaxRateIndex(taxRates), [taxRates]);
  const resolveLabel = useMemo(() => (id: string | null) => resolveTaxRateLabel(id, taxRateIndex), [taxRateIndex]);

  const filterFields: FilterField[] = [
    {
      type: 'select',
      name: 'kind',
      label: t('masters:hsnCode.list.filter.kind'),
      placeholder: t('masters:common.filter.all'),
      options: hsnKindOptions(t),
    },
  ];
  const kindFilterResult = hsnKindEnum.safeParse(listParams.filters.kind);
  const query = {
    page: listParams.page,
    pageSize: listParams.pageSize,
    search: listParams.search || undefined,
    sort: listParams.sort ? `${listParams.sort.key}:${listParams.sort.dir}` : undefined,
    status: listParams.status,
    kind: kindFilterResult.success ? kindFilterResult.data : undefined,
  };

  const list = useMasterList('hsn-codes', query);
  const columns = useHsnCodeColumns();
  const rows = useMemo<HsnCodeRow[]>(
    () => (list.data?.data ?? []).map((hsnCode) => ({ ...hsnCode, defaultTaxRateLabel: resolveLabel(hsnCode.defaultTaxRateId) })),
    [list.data, resolveLabel],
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
      <MastersListView<HsnCodeRow>
        createPermissions={BOOKKEEPER}
        tableId="masters.hsnCodes"
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        list={list}
        params={listParams}
        filterFields={filterFields}
        onRowClick={(row) => openEdit(row.id)}
        title={t('masters:common.pages.hsnCodes.title')}
        description={t('masters:common.pages.hsnCodes.description')}
        newLabel={t('masters:hsnCode.action.new')}
        onNew={openCreate}
        emptyTitle={t('masters:hsnCode.list.empty.title')}
        searchPlaceholder={t('masters:hsnCode.list.searchPlaceholder')}
        resourceLabelPlural={t('masters:hsnCode.list.resourcePlural')}
      />
      <MasterDetailPanel
        resource="hsn-codes"
        panel={panel}
        onClose={closePanel}
        createPermissions={BOOKKEEPER}
        editPermissions={BOOKKEEPER}
        titles={{
          view: t('masters:hsnCode.form.title'),
          create: t('masters:hsnCode.form.titleCreate'),
          edit: t('masters:hsnCode.form.titleEdit'),
        }}
        getDisplayLabel={(row) => row.code}
        descriptionItems={(row) => hsnCodeDescriptionItems(row, resolveLabel, t)}
        renderForm={({ mode, row, onSaved, onCancel }) => (
          <HsnCodeForm mode={mode} {...withDefined('hsnCode', row)} onSaved={onSaved} onCancel={onCancel} />
        )}
      />
    </>
  );
}
