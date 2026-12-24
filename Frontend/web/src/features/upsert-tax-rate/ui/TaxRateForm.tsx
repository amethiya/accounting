import type { TaxRateResponse } from '@books/shared';

import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { Form, asTyped } from '../../../shared/ui/index.js';
import type { TaxRateFormValues } from '../model/schema.js';
import { blankTaxRateFormValues, buildTaxRateFormSchema, taxRateCreatePayload, taxRateToFormValues, taxRateUpdatePayload } from '../model/schema.js';

export interface TaxRateFormProps {
  mode: 'create' | 'edit';
  taxRate?: TaxRateResponse;
  onSaved: (taxRate: TaxRateResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for a Tax Rate (T-0311 WP-E2). */
export function TaxRateForm({ mode, taxRate, onSaved, onCancel }: TaxRateFormProps) {
  const { t } = useMastersTranslation();
  const create = useCreateMaster('tax-rates');
  const update = useUpdateMaster('tax-rates');
  const save = useSaveRecord<TaxRateFormValues, TaxRateResponse>({
    record: taxRate,
    create: (values) => create.mutateAsync(taxRateCreatePayload(values)),
    patchOf: taxRateUpdatePayload,
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.name,
    onSaved,
    onCancel,
  });

  return (
    <Form
      id="tax-rate-form"
      actions="bar"
      initialValues={taxRate ? taxRateToFormValues(taxRate) : blankTaxRateFormValues()}
      schema={buildTaxRateFormSchema(mode)}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      sections={[
        {
          title: t('masters:taxRate.form.section.main'),
          fields: [
            { name: 'name', type: 'text', label: t('masters:taxRate.field.name.label'), required: true },
            { name: 'rate', type: 'percent', label: t('masters:taxRate.field.rate.label'), required: true },
            { name: 'cessRate', type: 'percent', label: t('masters:taxRate.field.cessRate.label') },
          ],
        },
      ]}
    />
  );
}
