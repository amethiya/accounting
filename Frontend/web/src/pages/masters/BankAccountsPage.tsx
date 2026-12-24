import type { BankAccountResponse } from '@books/shared';

import { bankAccountDescriptionItems, useBankAccountColumns } from '../../entities/bank-account/index.js';
import { useMasterList } from '../../entities/master/index.js';
import { BankAccountForm } from '../../features/upsert-bank-account/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { BOOKKEEPER, MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersListView } from '../../widgets/masters-list/index.js';

const SORT_KEYS = ['name', 'createdAt'] as const;

/** `GET /masters/bank-accounts` (T-0311 WP-E2). No resource-specific filters. */
export function BankAccountsPage() {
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

  const list = useMasterList('bank-accounts', query);
  const columns = useBankAccountColumns();

  return (
    <>
      <MastersListView<BankAccountResponse>
        createPermissions={BOOKKEEPER}
        tableId="masters.bankAccounts"
        columns={columns}
        rows={list.data?.data ?? []}
        getRowId={(row) => row.id}
        list={list}
        params={listParams}
        onRowClick={(row) => openEdit(row.id)}
        title={t('masters:common.pages.bankAccounts.title')}
        description={t('masters:common.pages.bankAccounts.description')}
        newLabel={t('masters:bankAccount.action.new')}
        onNew={openCreate}
        emptyTitle={t('masters:bankAccount.list.empty.title')}
        searchPlaceholder={t('masters:bankAccount.list.searchPlaceholder')}
        resourceLabelPlural={t('masters:bankAccount.list.resourcePlural')}
      />
      <MasterDetailPanel
        resource="bank-accounts"
        panel={panel}
        onClose={closePanel}
        createPermissions={BOOKKEEPER}
        editPermissions={BOOKKEEPER}
        titles={{
          view: t('masters:bankAccount.form.title'),
          create: t('masters:bankAccount.form.titleCreate'),
          edit: t('masters:bankAccount.form.titleEdit'),
        }}
        getDisplayLabel={(row) => row.name}
        descriptionItems={(row) => bankAccountDescriptionItems(row, t)}
        renderForm={({ mode, row, onSaved, onCancel }) => (
          <BankAccountForm mode={mode} {...withDefined('bankAccount', row)} onSaved={onSaved} onCancel={onCancel} />
        )}
      />
    </>
  );
}
