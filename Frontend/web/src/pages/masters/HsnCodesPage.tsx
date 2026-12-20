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
import { Alert, SegmentedControl } from '../../shared/ui/index.js';
import { MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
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

  const kindFilterOptions = useMemo(
    () => [{ value: '', label: t('masters:common.filter.all') }, ...hsnKindOptions(t)],
    [t],
  );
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
  const hasActiveFilters = listParams.search !== '' || listParams.status !== 'all' || Boolean(listParams.filters.kind);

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
        tableId="masters.hsnCodes"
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
          <SegmentedControl
            aria-label={t('masters:hsnCode.list.filter.kind')}
            options={kindFilterOptions}
            value={listParams.filters.kind ?? ''}
            onValueChange={(v) => listParams.setFilter('kind', v || null)}
          />
        }
        hasActiveFilters={hasActiveFilters}
        onClearFilters={listParams.clearFilters}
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
