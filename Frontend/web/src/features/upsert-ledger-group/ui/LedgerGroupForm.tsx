import type { LedgerGroupResponse } from '@books/shared';
import { useMemo } from 'react';

import { buildLedgerGroupIndex, collectDescendantIds, ledgerGroupPath, natureOptions, useAllLedgerGroups } from '../../../entities/ledger-group/index.js';
import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { Alert, Form, asTyped } from '../../../shared/ui/index.js';
import type { LedgerGroupFormValues } from '../model/schema.js';
import { blankLedgerGroupFormValues, buildLedgerGroupFormSchema, ledgerGroupCreatePayload, ledgerGroupToFormValues, ledgerGroupUpdatePayload } from '../model/schema.js';

export interface LedgerGroupFormProps {
  mode: 'create' | 'edit';
  group?: LedgerGroupResponse;
  onSaved: (group: LedgerGroupResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for a Ledger Group, including a System-row lock (name only) and a cycle-safe parent picker (T-0311 WP-E1). */
export function LedgerGroupForm({ mode, group, onSaved, onCancel }: LedgerGroupFormProps) {
  const { t } = useMastersTranslation();
  const { groups } = useAllLedgerGroups();
  const create = useCreateMaster('ledger-groups');
  const update = useUpdateMaster('ledger-groups');
  const save = useSaveRecord<LedgerGroupFormValues, LedgerGroupResponse>({
    record: group,
    create: (values) => create.mutateAsync(ledgerGroupCreatePayload(values)),
    patchOf: ledgerGroupUpdatePayload,
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.name,
    onSaved,
    onCancel,
  });
  const isSystem = group?.isSystem ?? false;

  const groupIndex = useMemo(() => buildLedgerGroupIndex(groups), [groups]);
  const parentOptions = useMemo(() => {
    const excluded = group ? new Set([group.id, ...collectDescendantIds(group.id, groups)]) : new Set<string>();
    return groups.filter((g) => !excluded.has(g.id)).map((g) => ({ value: g.id, label: ledgerGroupPath(g.id, groupIndex) || g.name }));
  }, [group, groups, groupIndex]);

  return (
    <Form
      id="ledger-group-form"
      actions="bar"
      initialValues={group ? ledgerGroupToFormValues(group) : blankLedgerGroupFormValues()}
      schema={buildLedgerGroupFormSchema(mode)}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      // A group inside another one is always of the same nature.
      derive={(patch) => {
        const parent = patch.parentId ? groupIndex.get(patch.parentId) : undefined;
        return parent ? { ...patch, nature: parent.nature } : patch;
      }}
      notice={isSystem ? <Alert tone="info" title={t('masters:ledgerGroup.systemNotice.title')} description={t('masters:ledgerGroup.systemNotice.body')} /> : null}
      sections={[
        {
          title: t('masters:ledgerGroup.form.section.main'),
          fields: [
            { name: 'name', type: 'text', label: t('masters:ledgerGroup.field.name.label'), required: true },
            {
              name: 'nature',
              type: 'select',
              label: t('masters:ledgerGroup.field.nature.label'),
              required: true,
              disabled: isSystem,
              options: natureOptions(t),
              hint: isSystem ? t('masters:ledgerGroup.field.nature.hintLocked') : undefined,
            },
            {
              name: 'parentId',
              type: 'combobox',
              label: t('masters:ledgerGroup.field.parentId.label'),
              disabled: isSystem,
              clearable: true,
              options: parentOptions,
              hint: isSystem ? t('masters:ledgerGroup.field.parentId.hintLocked') : t('masters:ledgerGroup.field.parentId.hint'),
            },
          ],
        },
      ]}
    />
  );
}
