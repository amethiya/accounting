import type { CostCentreResponse } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { useFieldErrorText, useMastersTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, ConfirmDialog, FormActions, FormField, FormGrid, FormSection, Input, toast } from '../../../shared/ui/index.js';
import { costCentreFormSchema, costCentrePayload } from '../model/schema.js';
import type { CostCentreFormValues } from '../model/schema.js';

export interface CostCentreFormProps {
  costCentre?: CostCentreResponse;
  onSaved: (costCentre: CostCentreResponse) => void;
  onCancel: () => void;
}

/** Create or edit a cost centre (M21): a name and an optional short code. */
export function CostCentreForm({ costCentre, onSaved, onCancel }: CostCentreFormProps) {
  const { t } = useMastersTranslation();
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const create = useCreateMaster('cost-centres');
  const update = useUpdateMaster('cost-centres');
  const submitting = create.isPending || update.isPending;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
  } = useForm<CostCentreFormValues>({
    resolver: zodResolver(costCentreFormSchema),
    defaultValues: { name: costCentre?.name ?? '', code: costCentre?.code ?? '' },
  });

  async function onSubmit(values: CostCentreFormValues) {
    setBanner(null);
    if (costCentre && !isDirty) {
      onCancel();
      return;
    }
    try {
      const body = costCentrePayload(values);
      const saved = costCentre ? await update.mutateAsync({ id: costCentre.id, patch: body }) : await create.mutateAsync(body);
      toast({ tone: 'success', title: t(costCentre ? 'masters:common.toast.updated' : 'masters:common.toast.created', { name: saved.name }) });
      onSaved(saved);
    } catch (error) {
      const result = applyApiError(error, setError, ['name', 'code'] as const);
      if (result.notFound) {
        toast({ tone: 'danger', title: t('masters:common.detail.recordGone') });
        onCancel();
        return;
      }
      setBanner(result.banner);
    }
  }

  return (
    <form id="cost-centre-form" className="flex flex-col gap-6" onSubmit={(e) => void handleSubmit(onSubmit)(e)}>
      <fieldset disabled={submitting} className="flex flex-col gap-0">
        {banner ? <Alert tone="danger" title={banner} className="mb-4" /> : null}
        <FormSection title={t('masters:costCentre.form.title')}>
          <FormGrid>
            <FormField label={t('masters:costCentre.field.name.label')} hint={t('masters:costCentre.field.name.hint')} required {...withDefined('error', fieldError(errors.name?.message))}>
              <Input maxLength={80} autoComplete="off" {...register('name')} />
            </FormField>
            <FormField label={t('masters:costCentre.field.code.label')} hint={t('masters:costCentre.field.code.hint')} {...withDefined('error', fieldError(errors.code?.message))}>
              <Input maxLength={20} autoComplete="off" {...register('code')} />
            </FormField>
          </FormGrid>
        </FormSection>
      </fieldset>
      <FormActions
        className="-mx-4 -mb-4 mt-2 sm:-mx-6"
        start={
          <Button type="button" variant="secondary" onClick={() => (isDirty ? setConfirmDiscardOpen(true) : onCancel())} disabled={submitting}>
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
