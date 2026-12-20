import type { TaxRateResponse } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { PercentRateField } from '../../../entities/tax-rate/index.js';
import { useFieldErrorText, useMastersTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { pickDirtyFields } from '../../../shared/lib/dirty-fields.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, ConfirmDialog, FormActions, FormField, FormGrid, FormSection, Input, toast } from '../../../shared/ui/index.js';
import type { TaxRateFormValues } from '../model/schema.js';
import {
  blankTaxRateFormValues,
  buildTaxRateFormSchema,
  taxRateCreatePayload,
  taxRateToFormValues,
  taxRateUpdatePayload,
} from '../model/schema.js';

export interface TaxRateFormProps {
  mode: 'create' | 'edit';
  taxRate?: TaxRateResponse;
  onSaved: (taxRate: TaxRateResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for a Tax Rate (T-0311 WP-E2). */
export function TaxRateForm({ mode, taxRate, onSaved, onCancel }: TaxRateFormProps) {
  const { t } = useMastersTranslation();
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const createMutation = useCreateMaster('tax-rates');
  const updateMutation = useUpdateMaster('tax-rates');
  const submitting = createMutation.isPending || updateMutation.isPending;

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<TaxRateFormValues>({
    resolver: zodResolver(buildTaxRateFormSchema(mode)),
    defaultValues: taxRate ? taxRateToFormValues(taxRate) : blankTaxRateFormValues(),
  });

  async function onSubmit(values: TaxRateFormValues) {
    setBanner(null);
    try {
      if (mode === 'create') {
        const created = await createMutation.mutateAsync(taxRateCreatePayload(values));
        toast({ tone: 'success', title: t('masters:common.toast.created', { name: created.name }) });
        onSaved(created);
        return;
      }
      const fullPatch = taxRateUpdatePayload(values);
      const patch = pickDirtyFields(fullPatch as Record<string, unknown>, dirtyFields as Record<string, unknown>);
      if (Object.keys(patch).length === 0) {
        onCancel();
        return;
      }
      const updated = await updateMutation.mutateAsync({ id: taxRate?.id ?? '', patch });
      toast({ tone: 'success', title: t('masters:common.toast.updated', { name: updated.name }) });
      onSaved(updated);
    } catch (error) {
      const result = applyApiError(error, setError, ['name', 'rate', 'cessRate'] as const);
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
      id="tax-rate-form"
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
    >
      <fieldset disabled={submitting} className="flex flex-col gap-0">
        {banner ? <Alert tone="danger" title={banner} className="mb-4" /> : null}

        <FormSection title={t('masters:taxRate.form.section.main')}>
          <FormGrid>
            <FormField label={t('masters:taxRate.field.name.label')} required {...withDefined('error', fieldError(errors.name?.message))}>
              <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField label={t('masters:taxRate.field.rate.label')} required {...withDefined('error', fieldError(errors.rate?.message))}>
              <Controller name="rate" control={control} render={({ field }) => <PercentRateField {...field} />} />
            </FormField>
            <FormField label={t('masters:taxRate.field.cessRate.label')} {...withDefined('error', fieldError(errors.cessRate?.message))}>
              <Controller name="cessRate" control={control} render={({ field }) => <PercentRateField {...field} />} />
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
