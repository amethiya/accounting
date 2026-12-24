import type { HsnCodeResponse } from '@books/shared';

import { hsnCodeLengthHint, hsnKindOptions } from '../../../entities/hsn-code/index.js';
import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { activeTaxRateOptions, useAllTaxRates } from '../../../entities/tax-rate/index.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { Form, asTyped } from '../../../shared/ui/index.js';
import type { HsnCodeFormValues } from '../model/schema.js';
import { blankHsnCodeFormValues, buildHsnCodeFormSchema, hsnCodeCreatePayload, hsnCodeToFormValues, hsnCodeUpdatePayload } from '../model/schema.js';

export interface HsnCodeFormProps {
  mode: 'create' | 'edit';
  hsnCode?: HsnCodeResponse;
  onSaved: (hsnCode: HsnCodeResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for an HSN/SAC code (T-0311 WP-E2). */
export function HsnCodeForm({ mode, hsnCode, onSaved, onCancel }: HsnCodeFormProps) {
  const { t } = useMastersTranslation();
  const { taxRates } = useAllTaxRates();
  const create = useCreateMaster('hsn-codes');
  const update = useUpdateMaster('hsn-codes');
  const save = useSaveRecord<HsnCodeFormValues, HsnCodeResponse>({
    record: hsnCode,
    create: (values) => create.mutateAsync(hsnCodeCreatePayload(values)),
    patchOf: hsnCodeUpdatePayload,
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.code,
    onSaved,
    onCancel,
  });

  return (
    <Form
      id="hsn-code-form"
      actions="bar"
      initialValues={hsnCode ? hsnCodeToFormValues(hsnCode) : blankHsnCodeFormValues()}
      schema={buildHsnCodeFormSchema(mode)}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      sections={[
        {
          title: t('masters:hsnCode.form.section.main'),
          fields: [
            { name: 'kind', type: 'segmented', label: t('masters:hsnCode.field.kind.label'), required: true, options: hsnKindOptions(t) },
            { name: 'code', type: 'text', label: t('masters:hsnCode.field.code.label'), required: true, inputMode: 'numeric', hint: (v) => hsnCodeLengthHint(t, v.kind) },
            {
              name: 'defaultTaxRateId',
              type: 'select',
              label: t('masters:hsnCode.field.defaultTaxRateId.label'),
              options: [{ value: '', label: t('masters:hsnCode.field.defaultTaxRateId.none') }, ...activeTaxRateOptions(taxRates)],
            },
            { name: 'description', type: 'textarea', label: t('masters:hsnCode.field.description.label'), required: true },
          ],
        },
      ]}
    />
  );
}
