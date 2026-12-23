import type { BankAccountResponse } from '@books/shared';

import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { Alert, Form, asTyped } from '../../../shared/ui/index.js';
import type { BankAccountFormValues } from '../model/schema.js';
import { bankAccountCreatePayload, bankAccountToFormValues, bankAccountUpdatePayload, blankBankAccountFormValues, buildBankAccountFormSchema } from '../model/schema.js';

export interface BankAccountFormProps {
  mode: 'create' | 'edit';
  bankAccount?: BankAccountResponse;
  onSaved: (bankAccount: BankAccountResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for a Bank Account (T-0311 WP-E2). `ledgerId` is never a form field: the service creates and links the control ledger automatically. */
export function BankAccountForm({ mode, bankAccount, onSaved, onCancel }: BankAccountFormProps) {
  const { t } = useMastersTranslation();
  const create = useCreateMaster('bank-accounts');
  const update = useUpdateMaster('bank-accounts');
  const save = useSaveRecord<BankAccountFormValues, BankAccountResponse>({
    record: bankAccount,
    create: (values) => create.mutateAsync(bankAccountCreatePayload(values)),
    patchOf: bankAccountUpdatePayload,
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.name,
    onSaved,
    onCancel,
  });

  return (
    <Form
      id="bank-account-form"
      actions="bar"
      initialValues={bankAccount ? bankAccountToFormValues(bankAccount) : blankBankAccountFormValues()}
      schema={buildBankAccountFormSchema(mode)}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      notice={mode === 'create' ? <Alert tone="info" title={t('masters:bankAccount.autoLedgerNotice')} /> : null}
      sections={[
        {
          title: t('masters:bankAccount.form.section.main'),
          fields: [
            { name: 'name', type: 'text', label: t('masters:bankAccount.field.name.label'), required: true },
            { name: 'bankName', type: 'text', label: t('masters:bankAccount.field.bankName.label') },
            { name: 'accountNumber', type: 'text', label: t('masters:bankAccount.field.accountNumber.label'), required: true, inputMode: 'numeric' },
            { name: 'ifsc', type: 'text', label: t('masters:bankAccount.field.ifsc.label'), required: true, uppercase: true, hint: t('masters:bankAccount.field.ifsc.hint') },
            { name: 'branch', type: 'text', label: t('masters:bankAccount.field.branch.label') },
          ],
        },
      ]}
    />
  );
}
