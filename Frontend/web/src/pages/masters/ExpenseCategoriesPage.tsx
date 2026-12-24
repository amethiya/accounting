import { useMemo } from 'react';

import type { ExpenseCategoryRow } from '../../entities/expense-category/index.js';
import { expenseCategoryDescriptionItems, useExpenseCategoryColumns } from '../../entities/expense-category/index.js';
import { resolveLedgerName, useResolvedLedgerNames } from '../../entities/expense-category/index.js';
import { useMasterList } from '../../entities/master/index.js';
import { ExpenseCategoryForm } from '../../features/upsert-expense-category/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { useMastersTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { BOOKKEEPER, MasterDetailPanel } from '../../widgets/master-detail-panel/index.js';
import { MastersListView } from '../../widgets/masters-list/index.js';

const SORT_KEYS = ['name', 'createdAt'] as const;

/** `GET /masters/expense-categories` (T-0311 WP-E2). Resolves each visible row's `ledgerId` to a name client-side via `useResolvedLedgerNames` — capped at 50 per page, per the ticket. */
export function ExpenseCategoriesPage() {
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

  const list = useMasterList('expense-categories', query);
  const columns = useExpenseCategoryColumns();
  const ledgerIds = useMemo(() => (list.data?.data ?? []).map((c) => c.ledgerId), [list.data]);
  const ledgerNames = useResolvedLedgerNames(ledgerIds);
  const resolveLabel = useMemo(() => (id: string | null) => resolveLedgerName(id, ledgerNames), [ledgerNames]);
  const rows = useMemo<ExpenseCategoryRow[]>(
    () => (list.data?.data ?? []).map((c) => ({ ...c, ledgerName: resolveLabel(c.ledgerId) })),
    [list.data, resolveLabel],
  );

  return (
    <>
      <MastersListView<ExpenseCategoryRow>
        createPermissions={BOOKKEEPER}
        tableId="masters.expenseCategories"
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        list={list}
        params={listParams}
        onRowClick={(row) => openEdit(row.id)}
        title={t('masters:common.pages.expenseCategories.title')}
        description={t('masters:common.pages.expenseCategories.description')}
        newLabel={t('masters:expenseCategory.action.new')}
        onNew={openCreate}
        emptyTitle={t('masters:expenseCategory.list.empty.title')}
        searchPlaceholder={t('masters:expenseCategory.list.searchPlaceholder')}
        resourceLabelPlural={t('masters:expenseCategory.list.resourcePlural')}
      />
      <MasterDetailPanel
        resource="expense-categories"
        panel={panel}
        onClose={closePanel}
        createPermissions={BOOKKEEPER}
        editPermissions={BOOKKEEPER}
        titles={{
          view: t('masters:expenseCategory.form.title'),
          create: t('masters:expenseCategory.form.titleCreate'),
          edit: t('masters:expenseCategory.form.titleEdit'),
        }}
        getDisplayLabel={(row) => row.name}
        descriptionItems={(row) => expenseCategoryDescriptionItems(row, resolveLabel, t)}
        renderForm={({ mode, row, onSaved, onCancel }) => (
          <ExpenseCategoryForm mode={mode} {...withDefined('expenseCategory', row)} onSaved={onSaved} onCancel={onCancel} />
        )}
      />
    </>
  );
}
