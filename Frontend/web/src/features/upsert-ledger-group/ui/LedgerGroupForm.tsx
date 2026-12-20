import type { LedgerGroupResponse } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import {
  buildLedgerGroupIndex,
  collectDescendantIds,
  ledgerGroupPath,
  natureOptions,
  useAllLedgerGroups,
} from '../../../entities/ledger-group/index.js';
import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { useFieldErrorText, useMastersTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { pickDirtyFields } from '../../../shared/lib/dirty-fields.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, Combobox, ConfirmDialog, FormActions, FormField, FormGrid, FormSection, Input, Select, toast } from '../../../shared/ui/index.js';
import type { LedgerGroupFormValues } from '../model/schema.js';
import {
  blankLedgerGroupFormValues,
  buildLedgerGroupFormSchema,
  ledgerGroupCreatePayload,
  ledgerGroupToFormValues,
  ledgerGroupUpdatePayload,
} from '../model/schema.js';

export interface LedgerGroupFormProps {
  mode: 'create' | 'edit';
  group?: LedgerGroupResponse;
  onSaved: (group: LedgerGroupResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for a Ledger Group, including a System-row lock (name only) and a cycle-safe parent picker (T-0311 WP-E1). */
export function LedgerGroupForm({ mode, group, onSaved, onCancel }: LedgerGroupFormProps) {
  const { t } = useMastersTranslation();
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const { groups } = useAllLedgerGroups();
  const createMutation = useCreateMaster('ledger-groups');
  const updateMutation = useUpdateMaster('ledger-groups');
  const submitting = createMutation.isPending || updateMutation.isPending;
  const isSystem = group?.isSystem ?? false;
  const natureOptionList = useMemo(() => natureOptions(t), [t]);

  const groupIndex = useMemo(() => buildLedgerGroupIndex(groups), [groups]);
  const excludedIds = useMemo(
    () => (group ? new Set([group.id, ...collectDescendantIds(group.id, groups)]) : new Set<string>()),
    [group, groups],
  );
  const parentOptions = useMemo(
    () =>
      groups
        .filter((g) => !excludedIds.has(g.id))
        .map((g) => ({ value: g.id, label: ledgerGroupPath(g.id, groupIndex) || g.name })),
    [groups, excludedIds, groupIndex],
  );

  const {
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<LedgerGroupFormValues>({
    resolver: zodResolver(buildLedgerGroupFormSchema(mode)),
    defaultValues: group ? ledgerGroupToFormValues(group) : blankLedgerGroupFormValues(),
  });

  async function onSubmit(values: LedgerGroupFormValues) {
    setBanner(null);
    try {
      if (mode === 'create') {
        const created = await createMutation.mutateAsync(ledgerGroupCreatePayload(values));
        toast({ tone: 'success', title: t('masters:common.toast.created', { name: created.name }) });
        onSaved(created);
        return;
      }
      const fullPatch = ledgerGroupUpdatePayload(values);
      const patch = pickDirtyFields(fullPatch as Record<string, unknown>, dirtyFields as Record<string, unknown>);
      if (Object.keys(patch).length === 0) {
        onCancel();
        return;
      }
      const updated = await updateMutation.mutateAsync({ id: group?.id ?? '', patch });
      toast({ tone: 'success', title: t('masters:common.toast.updated', { name: updated.name }) });
      onSaved(updated);
    } catch (error) {
      const result = applyApiError(error, setError, ['name', 'nature', 'parentId'] as const);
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
      id="ledger-group-form"
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
    >
      <fieldset disabled={submitting} className="flex flex-col gap-0">
        {banner ? <Alert tone="danger" title={banner} className="mb-4" /> : null}
        {isSystem ? (
          <Alert tone="info" title={t('masters:ledgerGroup.systemNotice.title')} description={t('masters:ledgerGroup.systemNotice.body')} />
        ) : null}

        <FormSection title={t('masters:ledgerGroup.form.section.main')}>
          <FormGrid>
            <FormField label={t('masters:ledgerGroup.field.name.label')} required {...withDefined('error', fieldError(errors.name?.message))}>
              <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField
              label={t('masters:ledgerGroup.field.nature.label')}
              required
              {...withDefined('error', fieldError(errors.nature?.message))}
              {...withDefined('hint', isSystem ? t('masters:ledgerGroup.field.nature.hintLocked') : undefined)}
            >
              <Controller
                name="nature"
                control={control}
                render={({ field }) => (
                  <Select
                    aria-label={t('masters:ledgerGroup.field.nature.label')}
                    options={natureOptionList}
                    value={field.value}
                    disabled={isSystem}
                    onValueChange={(v) => field.onChange(v)}
                  />
                )}
              />
            </FormField>
            <FormField
              label={t('masters:ledgerGroup.field.parentId.label')}
              {...withDefined('error', fieldError(errors.parentId?.message))}
              hint={isSystem ? t('masters:ledgerGroup.field.parentId.hintLocked') : t('masters:ledgerGroup.field.parentId.hint')}
            >
              <Controller
                name="parentId"
                control={control}
                render={({ field }) => (
                  <Combobox
                    aria-label={t('masters:ledgerGroup.field.parentId.label')}
                    options={parentOptions}
                    value={field.value || null}
                    disabled={isSystem}
                    clearable
                    onValueChange={(v) => {
                      field.onChange(v ?? '');
                      const parent = v ? groupIndex.get(v) : undefined;
                      if (parent) {
                        setValue('nature', parent.nature, { shouldDirty: true });
                      }
                    }}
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
