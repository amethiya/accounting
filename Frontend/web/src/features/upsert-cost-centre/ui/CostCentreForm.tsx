import type { CostCentreResponse } from '@books/shared';

import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { Form, asTyped } from '../../../shared/ui/index.js';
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
  const create = useCreateMaster('cost-centres');
  const update = useUpdateMaster('cost-centres');
  const save = useSaveRecord<CostCentreFormValues, CostCentreResponse>({
    record: costCentre,
    create: (values) => create.mutateAsync(costCentrePayload(values)),
    patchOf: costCentrePayload,
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.name,
    onSaved,
    onCancel,
  });

  return (
    <Form
      id="cost-centre-form"
      actions="bar"
      initialValues={{ name: costCentre?.name ?? '', code: costCentre?.code ?? '' }}
      schema={costCentreFormSchema}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      sections={[
        {
          title: t('masters:costCentre.form.title'),
          fields: [
            { name: 'name', type: 'text', label: t('masters:costCentre.field.name.label'), hint: t('masters:costCentre.field.name.hint'), required: true, autoComplete: 'off', validation: { maxLength: 80 } },
            { name: 'code', type: 'text', label: t('masters:costCentre.field.code.label'), hint: t('masters:costCentre.field.code.hint'), autoComplete: 'off', validation: { maxLength: 20 } },
          ],
        },
      ]}
    />
  );
}
