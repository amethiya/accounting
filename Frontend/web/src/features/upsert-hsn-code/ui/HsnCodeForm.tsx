import type { HsnCodeResponse } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { hsnCodeLengthHint, hsnKindOptions } from '../../../entities/hsn-code/index.js';
import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { activeTaxRateOptions, useAllTaxRates } from '../../../entities/tax-rate/index.js';
import { useFieldErrorText, useMastersTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { pickDirtyFields } from '../../../shared/lib/dirty-fields.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  ConfirmDialog,
  FormActions,
  FormField,
  FormGrid,
  FormSection,
  Input,
  SegmentedControl,
  Select,
  Textarea,
  toast,
} from '../../../shared/ui/index.js';
import type { HsnCodeFormValues } from '../model/schema.js';
import {
  blankHsnCodeFormValues,
  buildHsnCodeFormSchema,
  hsnCodeCreatePayload,
  hsnCodeToFormValues,
  hsnCodeUpdatePayload,
} from '../model/schema.js';

/** `Select` can't represent "no selection" with an empty string value — see `features/upsert-item/ui/ItemForm.tsx`'s identical note. */
const NO_TAX_RATE = '__none__';

export interface HsnCodeFormProps {
  mode: 'create' | 'edit';
  hsnCode?: HsnCodeResponse;
  onSaved: (hsnCode: HsnCodeResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for an HSN/SAC code (T-0311 WP-E2). */
export function HsnCodeForm({ mode, hsnCode, onSaved, onCancel }: HsnCodeFormProps) {
  const { t } = useMastersTranslation();
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const { taxRates } = useAllTaxRates();
  const createMutation = useCreateMaster('hsn-codes');
  const updateMutation = useUpdateMaster('hsn-codes');
  const submitting = createMutation.isPending || updateMutation.isPending;

  const kindOptionList = useMemo(() => hsnKindOptions(t), [t]);
  const taxRateOptions = useMemo(
    () => [{ value: NO_TAX_RATE, label: t('masters:hsnCode.field.defaultTaxRateId.none') }, ...activeTaxRateOptions(taxRates)],
    [taxRates, t],
  );

  const {
    control,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<HsnCodeFormValues>({
    resolver: zodResolver(buildHsnCodeFormSchema(mode)),
    defaultValues: hsnCode ? hsnCodeToFormValues(hsnCode) : blankHsnCodeFormValues(),
  });

  const kind = watch('kind');

  async function onSubmit(values: HsnCodeFormValues) {
    setBanner(null);
    try {
      if (mode === 'create') {
        const created = await createMutation.mutateAsync(hsnCodeCreatePayload(values));
        toast({ tone: 'success', title: t('masters:common.toast.created', { name: created.code }) });
        onSaved(created);
        return;
      }
      const fullPatch = hsnCodeUpdatePayload(values);
      const patch = pickDirtyFields(fullPatch as Record<string, unknown>, dirtyFields as Record<string, unknown>);
      if (Object.keys(patch).length === 0) {
        onCancel();
        return;
      }
      const updated = await updateMutation.mutateAsync({ id: hsnCode?.id ?? '', patch });
      toast({ tone: 'success', title: t('masters:common.toast.updated', { name: updated.code }) });
      onSaved(updated);
    } catch (error) {
      const result = applyApiError(error, setError, ['kind', 'code', 'description', 'defaultTaxRateId'] as const);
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
      id="hsn-code-form"
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
    >
      <fieldset disabled={submitting} className="flex flex-col gap-0">
        {banner ? <Alert tone="danger" title={banner} className="mb-4" /> : null}

        <FormSection title={t('masters:hsnCode.form.section.main')}>
          <FormGrid>
            <FormField label={t('masters:hsnCode.field.kind.label')} required {...withDefined('error', fieldError(errors.kind?.message))}>
              <Controller
                name="kind"
                control={control}
                render={({ field }) => (
                  <SegmentedControl
                    aria-label={t('masters:hsnCode.field.kind.label')}
                    options={kindOptionList}
                    value={field.value}
                    onValueChange={(v) => field.onChange(v)}
                  />
                )}
              />
            </FormField>
            <FormField
              label={t('masters:hsnCode.field.code.label')}
              required
              hint={hsnCodeLengthHint(t, kind)}
              {...withDefined('error', fieldError(errors.code?.message))}
            >
              <Controller
                name="code"
                control={control}
                render={({ field }) => <Input {...field} inputMode="numeric" className="tabular-nums" />}
              />
            </FormField>
            <FormField label={t('masters:hsnCode.field.defaultTaxRateId.label')} {...withDefined('error', fieldError(errors.defaultTaxRateId?.message))}>
              <Controller
                name="defaultTaxRateId"
                control={control}
                render={({ field }) => (
                  <Select
                    aria-label={t('masters:hsnCode.field.defaultTaxRateId.label')}
                    options={taxRateOptions}
                    value={field.value === '' ? NO_TAX_RATE : field.value}
                    onValueChange={(v) => field.onChange(v === NO_TAX_RATE ? '' : v)}
                  />
                )}
              />
            </FormField>
          </FormGrid>
          <FormField label={t('masters:hsnCode.field.description.label')} required {...withDefined('error', fieldError(errors.description?.message))}>
            <Controller name="description" control={control} render={({ field }) => <Textarea {...field} />} />
          </FormField>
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
