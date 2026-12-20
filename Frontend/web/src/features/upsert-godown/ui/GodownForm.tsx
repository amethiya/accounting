import type { GodownView } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { useCreateGodown, useUpdateGodown } from '../../../entities/godown/index.js';
import { useFieldErrorText, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { pickDirtyFields } from '../../../shared/lib/dirty-fields.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, ConfirmDialog, FormField, Input, Textarea, toast } from '../../../shared/ui/index.js';
import type { GodownFormValues } from '../model/schema.js';
import {
  blankGodownFormValues,
  buildGodownFormSchema,
  godownCreatePayload,
  godownToFormValues,
  godownUpdatePayload,
} from '../model/schema.js';

export interface GodownFormProps {
  mode: 'create' | 'edit';
  godown?: GodownView | undefined;
  onSaved: (godown: GodownView) => void;
  onCancel: () => void;
}

/** Create/edit form for a godown (T-1207 D5): name, code, address. Edit sends only the dirty fields. */
export function GodownForm({ mode, godown, onSaved, onCancel }: GodownFormProps) {
  const { t } = useInventoryTranslation();
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const createMutation = useCreateGodown();
  const updateMutation = useUpdateGodown();
  const submitting = createMutation.isPending || updateMutation.isPending;

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<GodownFormValues>({
    resolver: zodResolver(buildGodownFormSchema(mode)),
    defaultValues: godown ? godownToFormValues(godown) : blankGodownFormValues(),
  });

  async function onSubmit(values: GodownFormValues) {
    setBanner(null);
    try {
      if (mode === 'create') {
        const created = await createMutation.mutateAsync(godownCreatePayload(values));
        toast({ tone: 'success', title: t('inventory:godown.toast.created', { name: created.name }) });
        onSaved(created);
        return;
      }
      const patch = pickDirtyFields(godownUpdatePayload(values) as Record<string, unknown>, dirtyFields as Record<string, unknown>);
      if (Object.keys(patch).length === 0) {
        onCancel();
        return;
      }
      const updated = await updateMutation.mutateAsync({ id: godown?.id ?? '', patch });
      toast({ tone: 'success', title: t('inventory:godown.toast.updated', { name: updated.name }) });
      onSaved(updated);
    } catch (error) {
      const result = applyApiError(error, setError, ['name', 'code', 'address'] as const);
      if (result.notFound) {
        toast({ tone: 'danger', title: t('inventory:godown.gone') });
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
    <form id="godown-form" className="flex flex-col gap-6" onSubmit={(e) => void handleSubmit(onSubmit)(e)} noValidate>
      <fieldset disabled={submitting} className="flex flex-col gap-4">
        {banner ? <Alert tone="danger" title={banner} /> : null}
        <FormField label={t('inventory:godown.field.name')} required {...withDefined('error', fieldError(errors.name?.message))}>
          <Controller name="name" control={control} render={({ field }) => <Input {...field} maxLength={120} />} />
        </FormField>
        <FormField label={t('inventory:godown.field.code')} {...withDefined('error', fieldError(errors.code?.message))}>
          <Controller name="code" control={control} render={({ field }) => <Input {...field} maxLength={20} />} />
        </FormField>
        <FormField label={t('inventory:godown.field.address')} {...withDefined('error', fieldError(errors.address?.message))}>
          <Controller name="address" control={control} render={({ field }) => <Textarea {...field} rows={3} maxLength={500} />} />
        </FormField>
      </fieldset>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={handleCancel} disabled={submitting}>
          {t('common:actions.cancel')}
        </Button>
        <Button type="submit" loading={submitting}>
          {t('common:actions.save')}
        </Button>
      </div>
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
