import type { LedgerResponse } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { buildLedgerGroupIndex, ledgerGroupPath, useAllLedgerGroups } from '../../../entities/ledger-group/index.js';
import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { enumLabel, useFieldErrorText, useMastersTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { pickDirtyFields } from '../../../shared/lib/dirty-fields.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, Checkbox, Combobox, ConfirmDialog, FormActions, FormField, FormGrid, FormSection, Input, MoneyField, SegmentedControl, toast } from '../../../shared/ui/index.js';
import type { LedgerFormValues } from '../model/schema.js';
import {
  blankLedgerFormValues,
  buildLedgerFormSchema,
  ledgerCreatePayload,
  ledgerToFormValues,
  ledgerUpdatePayload,
} from '../model/schema.js';

export interface LedgerFormProps {
  mode: 'create' | 'edit';
  ledger?: LedgerResponse;
  onSaved: (ledger: LedgerResponse) => void;
  onCancel: () => void;
}

/**
 * Create/edit form for a Ledger. On edit, the group picker is restricted to
 * groups sharing the ledger's *current* group's nature — mirroring the
 * service's own 409 (T-0311 WP-E1: "changing a ledger's nature mid-life
 * would corrupt any posted balance").
 */
export function LedgerForm({ mode, ledger, onSaved, onCancel }: LedgerFormProps) {
  const { t } = useMastersTranslation();
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const { groups } = useAllLedgerGroups();
  const createMutation = useCreateMaster('ledgers');
  const updateMutation = useUpdateMaster('ledgers');
  const submitting = createMutation.isPending || updateMutation.isPending;

  const drCrOptions = useMemo(
    () => [
      { value: 'dr', label: enumLabel(t, 'drCr', 'dr') },
      { value: 'cr', label: enumLabel(t, 'drCr', 'cr') },
    ],
    [t],
  );
  const groupIndex = useMemo(() => buildLedgerGroupIndex(groups), [groups]);
  const currentNature = useMemo(
    () => (ledger ? groupIndex.get(ledger.groupId)?.nature : undefined),
    [ledger, groupIndex],
  );
  const groupOptions = useMemo(
    () =>
      groups
        .filter((g) => g.status === 'active')
        .filter((g) => (mode === 'edit' && currentNature ? g.nature === currentNature : true))
        .map((g) => ({ value: g.id, label: ledgerGroupPath(g.id, groupIndex) || g.name })),
    [groups, groupIndex, mode, currentNature],
  );

  const {
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<LedgerFormValues>({
    resolver: zodResolver(buildLedgerFormSchema(mode)),
    defaultValues: ledger ? ledgerToFormValues(ledger) : blankLedgerFormValues(),
  });

  const selectedGroupId = useWatch({ control, name: 'groupId' });
  const isExpenseGroup = groupIndex.get(selectedGroupId)?.nature === 'expense';

  async function onSubmit(values: LedgerFormValues) {
    setBanner(null);
    try {
      if (mode === 'create') {
        const created = await createMutation.mutateAsync(ledgerCreatePayload(values));
        toast({ tone: 'success', title: t('masters:common.toast.created', { name: created.name }) });
        onSaved(created);
        return;
      }
      const fullPatch = ledgerUpdatePayload(values);
      const patch = pickDirtyFields(fullPatch as Record<string, unknown>, dirtyFields as Record<string, unknown>);
      if (Object.keys(patch).length === 0) {
        onCancel();
        return;
      }
      const updated = await updateMutation.mutateAsync({ id: ledger?.id ?? '', patch });
      toast({ tone: 'success', title: t('masters:common.toast.updated', { name: updated.name }) });
      onSaved(updated);
    } catch (error) {
      const result = applyApiError(error, setError, ['name', 'code', 'groupId', 'openingBalance', 'openingDrCr', 'isNonCashExpense'] as const);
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
      id="ledger-form"
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
    >
      <fieldset disabled={submitting} className="flex flex-col gap-0">
        {banner ? <Alert tone="danger" title={banner} className="mb-4" /> : null}

        <FormSection title={t('masters:ledger.form.section.main')}>
          <FormGrid>
            <FormField label={t('masters:ledger.field.name.label')} required {...withDefined('error', fieldError(errors.name?.message))}>
              <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField label={t('masters:ledger.field.code.label')} {...withDefined('error', fieldError(errors.code?.message))}>
              <Controller name="code" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField
              label={t('masters:ledger.field.groupId.label')}
              required
              {...withDefined('error', fieldError(errors.groupId?.message))}
              {...withDefined('hint', mode === 'edit' && currentNature ? t('masters:ledger.field.groupId.hint') : undefined)}
            >
              <Controller
                name="groupId"
                control={control}
                render={({ field }) => (
                  <Combobox
                    aria-label={t('masters:ledger.field.groupId.label')}
                    options={groupOptions}
                    value={field.value || null}
                    onValueChange={(v) => {
                      field.onChange(v ?? '');
                      // Never offered, and never sent as true, where the API would reject it.
                      if (groupIndex.get(v ?? '')?.nature !== 'expense') setValue('isNonCashExpense', false, { shouldDirty: true });
                    }}
                  />
                )}
              />
            </FormField>
          </FormGrid>
        </FormSection>

        <FormSection title={t('masters:ledger.form.section.accounting')}>
          <FormGrid>
            <FormField label={t('masters:ledger.field.openingBalance.label')} {...withDefined('error', fieldError(errors.openingBalance?.message))}>
              <Controller name="openingBalance" control={control} render={({ field }) => <MoneyField {...field} />} />
            </FormField>
            <FormField label={t('masters:ledger.field.openingDrCr.label')} {...withDefined('error', fieldError(errors.openingDrCr?.message))}>
              <Controller
                name="openingDrCr"
                control={control}
                render={({ field }) => (
                  <SegmentedControl
                    aria-label={t('masters:ledger.field.openingDrCr.ariaLabel')}
                    options={drCrOptions}
                    value={field.value}
                    onValueChange={(v) => field.onChange(v)}
                  />
                )}
              />
            </FormField>
            {isExpenseGroup ? (
              <FormField
                label={t('masters:ledger.field.isNonCashExpense.label')}
                hint={t('masters:ledger.field.isNonCashExpense.hint')}
                {...withDefined('error', fieldError(errors.isNonCashExpense?.message))}
              >
                <Controller
                  name="isNonCashExpense"
                  control={control}
                  render={({ field }) => (
                    <Checkbox
                      aria-label={t('masters:ledger.field.isNonCashExpense.label')}
                      checked={field.value}
                      onChange={(e) => field.onChange(e.target.checked)}
                    />
                  )}
                />
              </FormField>
            ) : null}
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
