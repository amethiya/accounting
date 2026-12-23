import { COMPANY_STATES, gstinShape } from '@books/shared';
import type { Engagement } from '@books/shared';
import { useMemo, useRef } from 'react';

import { htmlLang, stateName, useAppTranslation } from '../../../shared/i18n/index.js';
import { monthOptions } from '../../../shared/lib/monthOptions.js';
import { Drawer, Form, asTyped } from '../../../shared/ui/index.js';
import type { FormHandle } from '../../../shared/ui/index.js';
import { addClientFormSchema, blankAddClientValues, parseAddClient } from '../model/schema.js';
import type { AddClientFormValues } from '../model/schema.js';
import { useAddPracticeClient } from '../model/useAddPracticeClient.js';

export interface AddClientSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  firmId: string;
  onCreated: (engagement: Engagement) => void;
}

/** A GSTIN starts with its state's code: fill the state from it while the state is still empty (as Masters does). */
function fillStateFromGstin(patch: Partial<AddClientFormValues>, values: AddClientFormValues): Partial<AddClientFormValues> {
  if (!patch.gstin || values.stateCode !== '' || !gstinShape.safeParse(patch.gstin).success) return patch;
  return { ...patch, stateCode: patch.gstin.slice(0, 2) };
}

/** "Add client" window (T-0603 B): name, legal name, GSTIN (prefills the state), PAN, state, first month of the year. */
export function AddClientSheet({ open, onOpenChange, firmId, onCreated }: AddClientSheetProps) {
  const { t, i18n } = useAppTranslation(['practice', 'common', 'enums']);
  const mutation = useAddPracticeClient(firmId);
  const form = useRef<FormHandle>(null);
  const months = useMemo(() => monthOptions(htmlLang(i18n.language)), [i18n.language]);
  const states = useMemo(
    () => COMPANY_STATES.map((s) => ({ value: s.code, label: t('practice:addClient.field.stateOption', { code: s.code, name: stateName(t, s.code) }) })),
    [t],
  );

  return (
    <Drawer open={open} onOpenChange={() => form.current?.cancel()} size="md" title={t('practice:addClient.title')} description={t('practice:addClient.description')}>
      <Form
        handle={form}
        actions="bar"
        submitLabel={t('practice:addClient.submit')}
        initialValues={blankAddClientValues()}
        derive={fillStateFromGstin}
        schema={addClientFormSchema}
        toBody={asTyped}
        onSubmit={async (values: AddClientFormValues) => onCreated(await mutation.mutateAsync(parseAddClient(values)))}
        onCancel={() => onOpenChange(false)}
        sections={[
          {
            title: t('practice:addClient.section.basic'),
            columns: 1,
            fields: [
              { name: 'name', type: 'text', label: t('practice:addClient.field.name'), required: true, autoFocus: true },
              { name: 'legalName', type: 'text', label: t('practice:addClient.field.legalName') },
            ],
          },
          {
            title: t('practice:addClient.section.tax'),
            fields: [
              { name: 'gstin', type: 'text', label: t('practice:addClient.field.gstin'), hint: t('practice:addClient.field.gstinHint'), uppercase: true },
              { name: 'pan', type: 'text', label: t('practice:addClient.field.pan'), uppercase: true },
              { name: 'stateCode', type: 'combobox', label: t('practice:addClient.field.stateCode'), options: states, placeholder: t('practice:addClient.field.statePlaceholder') },
              { name: 'fyStartMonth', type: 'select', label: t('practice:addClient.field.fyStartMonth'), options: months },
            ],
          },
        ]}
      />
    </Drawer>
  );
}
