import type { LedgerNature } from '@books/shared';
import { Plus } from 'lucide-react';
import { useMemo } from 'react';

import {
  buildLedgerGroupIndex,
  ledgerGroupDescriptionItems,
  natureOptions,
  useAllLedgerGroups,
} from '../../entities/ledger-group/index.js';
import { LedgerGroupForm } from '../../features/upsert-ledger-group/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import type { MasterStatusFilter } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { enumLabel, useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { Alert, Button, CanAny, PageHeader, SegmentedControl, TableToolbar } from '../../shared/ui/index.js';
import { LedgerGroupTree } from '../../widgets/ledger-group-tree/index.js';
import { BOOKKEEPER, MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersErrorState } from '../../widgets/masters-list/index.js';

/**
 * `GET /masters/ledger-groups?status=all&pageSize=200`, paged through in
 * full by `useAllLedgerGroups` (T-0311 WP-E1) — the whole set renders as a
 * tree, not a paginated table, so status/nature filtering and search are
 * all client-side.
 */
export function LedgerGroupsPage() {
  const { t } = useMastersTranslation();
  const statusOptions = useMemo(
    () => [
      { value: 'all', label: t('masters:common.filter.all') },
      { value: 'active', label: enumLabel(t, 'masterStatusValue', 'active') },
      { value: 'inactive', label: enumLabel(t, 'masterStatusValue', 'inactive') },
    ],
    [t],
  );
  const listParams = useListQueryParams({ allowedSortKeys: [], filterKeys: ['nature'] });
  const { panel, openCreate, openEdit, closePanel } = usePanelParam();
  const { groups, isLoading, isError, error, refetch, truncated } = useAllLedgerGroups();
  const groupIndex = useMemo(() => buildLedgerGroupIndex(groups), [groups]);
  const natureFilter = (listParams.filters.nature as LedgerNature | undefined) ?? undefined;

  if (isError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title={t('masters:common.pages.chartOfAccounts.title')}
          description={t('masters:common.pages.chartOfAccounts.description')}
          primaryAction={
            <CanAny permissions={BOOKKEEPER}>
              <Button type="button" onClick={openCreate} className="shrink-0">
                <Plus aria-hidden="true" className="h-4 w-4" />
                {t('masters:ledgerGroup.action.new')}
              </Button>
            </CanAny>
          }
        />
        <MastersErrorState error={error} onRetry={refetch} resourceLabelPlural={t('masters:ledgerGroup.list.resourcePlural')} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('masters:common.pages.chartOfAccounts.title')}
        description={t('masters:common.pages.chartOfAccounts.description')}
        primaryAction={
          <CanAny permissions={BOOKKEEPER}>
            <Button type="button" onClick={openCreate} className="shrink-0">
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('masters:ledgerGroup.action.new')}
            </Button>
          </CanAny>
        }
      />
      {truncated ? (
        <Alert
          tone="info"
          title={t('masters:ledgerGroup.list.truncated.title')}
          description={t('masters:ledgerGroup.list.truncated.body')}
        />
      ) : null}

      <TableToolbar
        search={{
          value: listParams.searchInput,
          onChange: listParams.setSearchInput,
          placeholder: t('masters:ledgerGroup.list.searchPlaceholder'),
        }}
        filters={{
          fields: [
            {
              type: 'select',
              name: 'nature',
              label: t('masters:ledgerGroup.field.nature.label'),
              placeholder: t('masters:ledgerGroup.list.filter.allNatures'),
              options: natureOptions(t),
            },
          ],
          values: listParams.filters,
          onApply: listParams.setFilters,
        }}
        start={
          <SegmentedControl
            aria-label={t('masters:common.filter.status.label')}
            options={statusOptions}
            value={listParams.status}
            onValueChange={(v) => listParams.setStatus(v as MasterStatusFilter)}
          />
        }
      />

      <LedgerGroupTree
        groups={groups}
        loading={isLoading}
        search={listParams.search}
        statusFilter={listParams.status}
        natureFilter={natureFilter}
        onRowClick={(group) => openEdit(group.id)}
      />

      <MasterDetailPanel
        resource="ledger-groups"
        panel={panel}
        onClose={closePanel}
        createPermissions={BOOKKEEPER}
        editPermissions={BOOKKEEPER}
        titles={{
          view: t('masters:ledgerGroup.form.title'),
          create: t('masters:ledgerGroup.form.titleCreate'),
          edit: t('masters:ledgerGroup.form.titleEdit'),
        }}
        getDisplayLabel={(row) => row.name}
        descriptionItems={(row) => ledgerGroupDescriptionItems(row, groupIndex, t)}
        renderForm={({ mode, row, onSaved, onCancel }) => (
          <LedgerGroupForm mode={mode} {...withDefined('group', row)} onSaved={onSaved} onCancel={onCancel} />
        )}
      />
    </div>
  );
}
