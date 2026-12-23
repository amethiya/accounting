import type { ExpenseCategoryResponse } from '@books/shared';

import { useCreateMaster, useMasterDetail, useUpdateMaster } from '../../../entities/master/index.js';
import { listMasters } from '../../../shared/api/masters.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { Form, asTyped } from '../../../shared/ui/index.js';
import type { ExpenseCategoryFormValues } from '../model/schema.js';
import { blankExpenseCategoryFormValues, buildExpenseCategoryFormSchema, expenseCategoryCreatePayload, expenseCategoryToFormValues, expenseCategoryUpdatePayload } from '../model/schema.js';

export interface ExpenseCategoryFormProps {
  mode: 'create' | 'edit';
  expenseCategory?: ExpenseCategoryResponse;
  onSaved: (expenseCategory: ExpenseCategoryResponse) => void;
  onCancel: () => void;
}

/**
 * Create/edit form for an Expense Category (T-0311 WP-E2). The ledger is searched on the server as the person types. Leaving it
 * empty on create lets the service create a same-named ledger under Indirect Expenses; clearing it on edit sends `ledgerId: null`.
 */
export function ExpenseCategoryForm({ mode, expenseCategory, onSaved, onCancel }: ExpenseCategoryFormProps) {
  const { t } = useMastersTranslation();
  const create = useCreateMaster('expense-categories');
  const update = useUpdateMaster('expense-categories');
  const current = useMasterDetail('ledgers', expenseCategory?.ledgerId ?? null).data;
  const save = useSaveRecord<ExpenseCategoryFormValues, ExpenseCategoryResponse>({
    record: expenseCategory,
    create: (values) => create.mutateAsync(expenseCategoryCreatePayload(values)),
    patchOf: expenseCategoryUpdatePayload,
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.name,
    onSaved,
    onCancel,
  });

  return (
    <Form
      id="expense-category-form"
      actions="bar"
      initialValues={expenseCategory ? expenseCategoryToFormValues(expenseCategory) : blankExpenseCategoryFormValues()}
      schema={buildExpenseCategoryFormSchema(mode)}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      sections={[
        {
          title: t('masters:expenseCategory.form.section.main'),
          fields: [
            { name: 'name', type: 'text', label: t('masters:expenseCategory.field.name.label'), required: true },
            {
              name: 'ledgerId',
              type: 'combobox',
              label: t('masters:expenseCategory.field.ledgerId.label'),
              hint: mode === 'create' ? t('masters:expenseCategory.field.ledgerId.hintCreate') : t('masters:expenseCategory.field.ledgerId.hintEdit'),
              placeholder: t('masters:expenseCategory.field.ledgerId.placeholder'),
              emptyText: t('masters:expenseCategory.field.ledgerId.empty'),
              clearable: true,
              selectedOption: current ? { value: current.id, label: current.name } : undefined,
              searchOptions: async (search) => {
                const found = await listMasters('ledgers', { search: search || undefined, status: 'active', pageSize: 20 });
                return found.data.map((ledger) => ({ value: ledger.id, label: ledger.name }));
              },
            },
          ],
        },
      ]}
    />
  );
}
