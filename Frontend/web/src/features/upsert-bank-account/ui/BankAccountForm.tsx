import type { BankAccountResponse } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { useFieldErrorText, useMastersTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { pickDirtyFields } from '../../../shared/lib/dirty-fields.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, ConfirmDialog, FormActions, FormField, FormGrid, FormSection, Input, toast } from '../../../shared/ui/index.js';
import type { BankAccountFormValues } from '../model/schema.js';
import {
  bankAccountCreatePayload,
  bankAccountToFormValues,
  bankAccountUpdatePayload,
  blankBankAccountFormValues,
  buildBankAccountFormSchema,
} from '../model/schema.js';

export interface BankAccountFormProps {
  mode: 'create' | 'edit';
  bankAccount?: BankAccountResponse;
  onSaved: (bankAccount: BankAccountResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for a Bank Account (T-0311 WP-E2). `ledgerId` is never a form field — the service creates and links the control ledger automatically. */
export function BankAccountForm({ mode, bankAccount, onSaved, onCancel }: BankAccountFormProps) {
  const { t } = useMastersTranslation();
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const createMutation = useCreateMaster('bank-accounts');
  const updateMutation = useUpdateMaster('bank-accounts');
  const submitting = createMutation.isPending || updateMutation.isPending;

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<BankAccountFormValues>({
    resolver: zodResolver(buildBankAccountFormSchema(mode)),
    defaultValues: bankAccount ? bankAccountToFormValues(bankAccount) : blankBankAccountFormValues(),
  });

  async function onSubmit(values: BankAccountFormValues) {
    setBanner(null);
    try {
      if (mode === 'create') {
        const created = await createMutation.mutateAsync(bankAccountCreatePayload(values));
        toast({ tone: 'success', title: t('masters:common.toast.created', { name: created.name }) });
        onSaved(created);
        return;
      }
      const fullPatch = bankAccountUpdatePayload(values);
      const patch = pickDirtyFields(fullPatch as Record<string, unknown>, dirtyFields as Record<string, unknown>);
      if (Object.keys(patch).length === 0) {
        onCancel();
        return;
      }
      const updated = await updateMutation.mutateAsync({ id: bankAccount?.id ?? '', patch });
      toast({ tone: 'success', title: t('masters:common.toast.updated', { name: updated.name }) });
      onSaved(updated);
    } catch (error) {
      const result = applyApiError(error, setError, ['name', 'bankName', 'accountNumber', 'ifsc', 'branch'] as const);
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
      id="bank-account-form"
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
    >
      <fieldset disabled={submitting} className="flex flex-col gap-0">
        {banner ? <Alert tone="danger" title={banner} className="mb-4" /> : null}

        {mode === 'create' ? (
          <Alert tone="info" title={t('masters:bankAccount.autoLedgerNotice')} />
        ) : null}

        <FormSection title={t('masters:bankAccount.form.section.main')}>
          <FormGrid>
            <FormField label={t('masters:bankAccount.field.name.label')} required {...withDefined('error', fieldError(errors.name?.message))}>
              <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField label={t('masters:bankAccount.field.bankName.label')} {...withDefined('error', fieldError(errors.bankName?.message))}>
              <Controller name="bankName" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField label={t('masters:bankAccount.field.accountNumber.label')} required {...withDefined('error', fieldError(errors.accountNumber?.message))}>
              <Controller
                name="accountNumber"
                control={control}
                render={({ field }) => <Input {...field} inputMode="numeric" className="tabular-nums" />}
              />
            </FormField>
            <FormField label={t('masters:bankAccount.field.ifsc.label')} required hint={t('masters:bankAccount.field.ifsc.hint')} {...withDefined('error', fieldError(errors.ifsc?.message))}>
              <Controller
                name="ifsc"
                control={control}
                render={({ field }) => (
                  <Input {...field} onChange={(e) => field.onChange(e.target.value.toUpperCase())} />
                )}
              />
            </FormField>
            <FormField label={t('masters:bankAccount.field.branch.label')} {...withDefined('error', fieldError(errors.branch?.message))}>
              <Controller name="branch" control={control} render={({ field }) => <Input {...field} />} />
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
