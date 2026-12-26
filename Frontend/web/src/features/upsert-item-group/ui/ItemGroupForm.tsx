import { createItemGroupBody } from '@books/shared';
import type { CreateItemGroupBody, ItemGroupKind, ItemGroupResponse } from '@books/shared';

import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { Form, asTyped } from '../../../shared/ui/index.js';

export interface ItemGroupFormProps {
  group?: ItemGroupResponse;
  onSaved: (group: ItemGroupResponse) => void;
  onCancel: () => void;
}

const KINDS: ItemGroupKind[] = ['group', 'category'];

/** Create or rename an item group or category (T-6601). Which of the two it is cannot change later. */
export function ItemGroupForm({ group, onSaved, onCancel }: ItemGroupFormProps) {
  const { t } = useMastersTranslation();
  const create = useCreateMaster('item-groups');
  const update = useUpdateMaster('item-groups');
  const save = useSaveRecord<CreateItemGroupBody, ItemGroupResponse>({
    record: group,
    create: (values) => create.mutateAsync({ ...values, name: values.name.trim() }),
    patchOf: (values) => ({ name: values.name.trim() }),
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.name,
    onSaved,
    onCancel,
  });

  return (
    <Form
      id="item-group-form"
      actions="bar"
      initialValues={{ kind: group?.kind ?? 'group', name: group?.name ?? '' }}
      schema={createItemGroupBody}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      sections={[
        {
          title: t('masters:itemGroup.form.title'),
          fields: [
            {
              name: 'kind',
              type: 'segmented',
              label: t('masters:itemGroup.field.kind.label'),
              hint: t('masters:itemGroup.field.kind.hint'),
              wide: true,
              show: () => !group,
              options: KINDS.map((value) => ({ value, label: t(`masters:itemGroup.kind.${value}`) })),
            },
            { name: 'name', type: 'text', label: t('masters:itemGroup.field.name.label'), hint: t('masters:itemGroup.field.name.hint'), required: true, autoComplete: 'off', validation: { maxLength: 80 } },
          ],
        },
      ]}
    />
  );
}
