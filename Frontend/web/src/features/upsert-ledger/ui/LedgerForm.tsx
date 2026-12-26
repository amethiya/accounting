import type { LedgerResponse } from '@books/shared';
import { useMemo } from 'react';

import { buildLedgerGroupIndex, ledgerGroupPath, useAllLedgerGroups } from '../../../entities/ledger-group/index.js';
import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { enumLabel, useMastersTranslation } from '../../../shared/i18n/index.js';
import { Form, asTyped } from '../../../shared/ui/index.js';
import type { LedgerFormValues } from '../model/schema.js';
import { blankLedgerFormValues, buildLedgerFormSchema, ledgerCreatePayload, ledgerToFormValues, ledgerUpdatePayload } from '../model/schema.js';

export interface LedgerFormProps {
  mode: 'create' | 'edit';
  ledger?: LedgerResponse;
  onSaved: (ledger: LedgerResponse) => void;
  onCancel: () => void;
}

/**
 * Create/edit form for a Ledger. On edit, the group picker is restricted to groups sharing the ledger's *current* group's
 * nature, mirroring the service's own 409 (T-0311 WP-E1: "changing a ledger's nature mid-life would corrupt any posted balance").
 */
export function LedgerForm({ mode, ledger, onSaved, onCancel }: LedgerFormProps) {
  const { t } = useMastersTranslation();
  const { groups } = useAllLedgerGroups();
  const create = useCreateMaster('ledgers');
  const update = useUpdateMaster('ledgers');
  const save = useSaveRecord<LedgerFormValues, LedgerResponse>({
    record: ledger,
    create: (values) => create.mutateAsync(ledgerCreatePayload(values)),
    patchOf: ledgerUpdatePayload,
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.name,
    onSaved,
    onCancel,
  });

  const groupIndex = useMemo(() => buildLedgerGroupIndex(groups), [groups]);
  const currentNature = ledger ? groupIndex.get(ledger.groupId)?.nature : undefined;
  const isExpense = (groupId: string) => groupIndex.get(groupId)?.nature === 'expense';
  const groupOptions = useMemo(
    () =>
      groups
        .filter((g) => g.status === 'active' && (!currentNature || g.nature === currentNature))
        .map((g) => ({ value: g.id, label: ledgerGroupPath(g.id, groupIndex) || g.name })),
    [groups, groupIndex, currentNature],
  );

  return (
    <Form
      id="ledger-form"
      actions="bar"
      initialValues={ledger ? ledgerToFormValues(ledger) : blankLedgerFormValues()}
      schema={buildLedgerFormSchema(mode)}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      // "Non-cash" is only for expenses: never offered, and never sent as true, where the API would reject it.
      derive={(patch) => (patch.groupId !== undefined && !isExpense(patch.groupId) ? { ...patch, isNonCashExpense: false } : patch)}
      sections={[
        {
          title: t('masters:ledger.form.section.main'),
          fields: [
            { name: 'name', type: 'text', label: t('masters:ledger.field.name.label'), required: true },
            { name: 'code', type: 'text', label: t('masters:ledger.field.code.label') },
            { name: 'alias', type: 'text', label: t('masters:party.field.alias.label'), hint: t('masters:party.field.alias.hint') },
            { name: 'groupId', type: 'combobox', label: t('masters:ledger.field.groupId.label'), required: true, options: groupOptions, hint: currentNature ? t('masters:ledger.field.groupId.hint') : undefined },
          ],
        },
        {
          title: t('masters:ledger.form.section.accounting'),
          fields: [
            { name: 'openingBalance', type: 'money', label: t('masters:ledger.field.openingBalance.label') },
            {
              name: 'openingDrCr',
              type: 'segmented',
              label: t('masters:ledger.field.openingDrCr.label'),
              options: [
                { value: 'dr', label: enumLabel(t, 'drCr', 'dr') },
                { value: 'cr', label: enumLabel(t, 'drCr', 'cr') },
              ],
            },
            { name: 'isNonCashExpense', type: 'checkbox', label: t('masters:ledger.field.isNonCashExpense.label'), hint: t('masters:ledger.field.isNonCashExpense.hint'), show: (v) => isExpense(v.groupId) },
          ],
        },
      ]}
    />
  );
}
