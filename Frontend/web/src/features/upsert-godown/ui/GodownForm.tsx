import type { GodownView } from '@books/shared';

import { useCreateGodown, useUpdateGodown } from '../../../entities/godown/index.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { useInventoryTranslation } from '../../../shared/i18n/index.js';
import { Form, asTyped } from '../../../shared/ui/index.js';
import type { GodownFormValues } from '../model/schema.js';
import { blankGodownFormValues, buildGodownFormSchema, godownCreatePayload, godownToFormValues, godownUpdatePayload } from '../model/schema.js';

export interface GodownFormProps {
  mode: 'create' | 'edit';
  godown?: GodownView | undefined;
  onSaved: (godown: GodownView) => void;
  onCancel: () => void;
}

/** Create/edit form for a godown (T-1207 D5): name, code, address. Edit sends only the changed fields. */
export function GodownForm({ mode, godown, onSaved, onCancel }: GodownFormProps) {
  const { t } = useInventoryTranslation();
  const create = useCreateGodown();
  const update = useUpdateGodown();
  const save = useSaveRecord<GodownFormValues, GodownView>({
    record: godown,
    create: (values) => create.mutateAsync(godownCreatePayload(values)),
    patchOf: godownUpdatePayload,
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.name,
    onSaved,
    onCancel,
    words: {
      created: (name) => t('inventory:godown.toast.created', { name }),
      updated: (name) => t('inventory:godown.toast.updated', { name }),
      gone: t('inventory:godown.gone'),
    },
  });

  return (
    <Form
      id="godown-form"
      columns={1}
      initialValues={godown ? godownToFormValues(godown) : blankGodownFormValues()}
      schema={buildGodownFormSchema(mode)}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      fields={[
        { name: 'name', type: 'text', label: t('inventory:godown.field.name'), required: true, validation: { maxLength: 120 } },
        { name: 'code', type: 'text', label: t('inventory:godown.field.code'), validation: { maxLength: 20 } },
        { name: 'address', type: 'textarea', label: t('inventory:godown.field.address'), validation: { maxLength: 500 } },
      ]}
    />
  );
}
