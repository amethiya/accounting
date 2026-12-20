import type { ExpenseCategoryResponse } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { useCreateMaster, useMasterDetail, useMasterList, useUpdateMaster } from '../../../entities/master/index.js';
import { useFieldErrorText, useMastersTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { pickDirtyFields } from '../../../shared/lib/dirty-fields.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, Combobox, ConfirmDialog, FormActions, FormField, FormGrid, FormSection, Input, toast } from '../../../shared/ui/index.js';
import type { ExpenseCategoryFormValues } from '../model/schema.js';
import {
  blankExpenseCategoryFormValues,
  buildExpenseCategoryFormSchema,
  expenseCategoryCreatePayload,
  expenseCategoryToFormValues,
  expenseCategoryUpdatePayload,
} from '../model/schema.js';

export interface ExpenseCategoryFormProps {
  mode: 'create' | 'edit';
  expenseCategory?: ExpenseCategoryResponse;
  onSaved: (expenseCategory: ExpenseCategoryResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for an Expense Category (T-0311 WP-E2). `ledgerId` is an async `Combobox` over `GET /masters/ledgers?search=` — leaving it empty on create lets the service create a same-named ledger under Indirect Expenses; clearing it on edit sends `ledgerId: null`. */
export function ExpenseCategoryForm({ mode, expenseCategory, onSaved, onCancel }: ExpenseCategoryFormProps) {
  const { t } = useMastersTranslation();
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const createMutation = useCreateMaster('expense-categories');
  const updateMutation = useUpdateMaster('expense-categories');
  const submitting = createMutation.isPending || updateMutation.isPending;

  // The caller debounces server search itself (`Combobox`'s own contract) — 300ms, matching the rest of T-0311's search inputs.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const ledgerSearch = useMasterList('ledgers', { search: debouncedSearch || undefined, status: 'active', pageSize: 20 });
  // Resolves the *currently selected* ledger's name so it displays correctly on open, even before any search has run (it may not be in the first search page, or there may be no search yet).
  const initialLedgerId = expenseCategory?.ledgerId ?? null;
  const initialLedgerDetail = useMasterDetail('ledgers', initialLedgerId);

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<ExpenseCategoryFormValues>({
    resolver: zodResolver(buildExpenseCategoryFormSchema(mode)),
    defaultValues: expenseCategory ? expenseCategoryToFormValues(expenseCategory) : blankExpenseCategoryFormValues(),
  });

  // Resolves the *currently selected* ledger's name too, so it keeps showing after the user
  // types a new search that no longer contains it in its result page.
  const selectedLedgerId = useWatch({ control, name: 'ledgerId' }) || null;
  const selectedLedgerDetail = useMasterDetail('ledgers', selectedLedgerId);

  const ledgerOptions = useMemo(() => {
    const fromSearch = (ledgerSearch.data?.data ?? []).map((l) => ({ value: l.id, label: l.name }));
    const extras: { value: string; label: string }[] = [];
    for (const candidate of [initialLedgerDetail.data, selectedLedgerDetail.data]) {
      if (candidate && !fromSearch.some((o) => o.value === candidate.id) && !extras.some((o) => o.value === candidate.id)) {
        extras.push({ value: candidate.id, label: candidate.name });
      }
    }
    return [...extras, ...fromSearch];
  }, [ledgerSearch.data, initialLedgerDetail.data, selectedLedgerDetail.data]);

  async function onSubmit(values: ExpenseCategoryFormValues) {
    setBanner(null);
    try {
      if (mode === 'create') {
        const created = await createMutation.mutateAsync(expenseCategoryCreatePayload(values));
        toast({ tone: 'success', title: t('masters:common.toast.created', { name: created.name }) });
        onSaved(created);
        return;
      }
      const fullPatch = expenseCategoryUpdatePayload(values);
      const patch = pickDirtyFields(fullPatch as Record<string, unknown>, dirtyFields as Record<string, unknown>);
      if (Object.keys(patch).length === 0) {
        onCancel();
        return;
      }
      const updated = await updateMutation.mutateAsync({ id: expenseCategory?.id ?? '', patch });
      toast({ tone: 'success', title: t('masters:common.toast.updated', { name: updated.name }) });
      onSaved(updated);
    } catch (error) {
      const result = applyApiError(error, setError, ['name', 'ledgerId'] as const);
      if (result.notFound) {
        toast({ tone: 'danger', title: t('masters:common.detail.recordGone') });
        onCancel();
        return;
      }
      setBanner(result.banner);
    }
  }

  function handleCancel() {
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onCancel();
  }

  return (
    <form
      id="expense-category-form"
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
    >
      <fieldset disabled={submitting} className="flex flex-col gap-0">
        {banner ? <Alert tone="danger" title={banner} className="mb-4" /> : null}

        <FormSection title={t('masters:expenseCategory.form.section.main')}>
          <FormGrid>
            <FormField label={t('masters:expenseCategory.field.name.label')} required {...withDefined('error', fieldError(errors.name?.message))}>
              <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField
              label={t('masters:expenseCategory.field.ledgerId.label')}
              hint={
                mode === 'create'
                  ? t('masters:expenseCategory.field.ledgerId.hintCreate')
                  : t('masters:expenseCategory.field.ledgerId.hintEdit')
              }
              {...withDefined('error', fieldError(errors.ledgerId?.message))}
            >
              <Controller
                name="ledgerId"
                control={control}
                render={({ field }) => (
                  <Combobox
                    aria-label={t('masters:expenseCategory.field.ledgerId.label')}
                    placeholder={t('masters:expenseCategory.field.ledgerId.placeholder')}
                    clearable
                    loading={ledgerSearch.isFetching}
                    emptyText={t('masters:expenseCategory.field.ledgerId.empty')}
                    options={ledgerOptions}
                    value={field.value || null}
                    onValueChange={(v) => field.onChange(v ?? '')}
                    onSearchChange={setSearchInput}
                  />
                )}
              />
            </FormField>
          </FormGrid>
        </FormSection>
      </fieldset>

      <FormActions
        className="-mx-4 -mb-4 mt-2 sm:-mx-6"
        start={
          <Button type="button" variant="secondary" onClick={handleCancel} disabled={submitting}>
          {t('common:actions.cancel')}
        </Button>
        }
        end={
          <Button type="submit" loading={submitting}>
          {t('common:actions.save')}
        </Button>
        }
      />

      <ConfirmDialog
        open={confirmDiscardOpen}
        onOpenChange={setConfirmDiscardOpen}
        title={t('masters:common.discard.title')}
        description={t('masters:common.discard.body')}
        confirmLabel={t('common:actions.discard')}
        tone="danger"
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onCancel();
        }}
      />
    </form>
  );
}
