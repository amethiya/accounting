import type { SettingsView } from '@books/shared';

import { SettingsForm, useSectionSave } from '../../../entities/company-settings/index.js';
import { LedgerCombobox } from '../../../entities/ledger/index.js';
import type { LedgerOption } from '../../../entities/ledger/index.js';
import { putDocumentDefaults } from '../../../shared/api/settings.js';
import { useSettingsTranslation } from '../../../shared/i18n/index.js';

interface Values {
  taxInclusivePricing: boolean;
  roundOffEnabled: boolean;
  ledgerId: LedgerOption | null;
  defaultPaymentTermsDays: string;
}

function toValues({ documentDefaults: d }: SettingsView): Values {
  return {
    taxInclusivePricing: d.taxInclusivePricing,
    roundOffEnabled: d.roundOff.enabled,
    ledgerId: d.roundOff.ledger ? { id: d.roundOff.ledger.id, name: d.roundOff.ledger.name, groupName: '' } : null,
    defaultPaymentTermsDays: String(d.defaultPaymentTermsDays),
  };
}

export interface EditDocumentDefaultsFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

/** T-0903 D5: how documents are priced and rounded, and the default payment terms. */
export function EditDocumentDefaultsForm({ settings, canEdit }: EditDocumentDefaultsFormProps) {
  const { t } = useSettingsTranslation();
  const section = useSectionSave(putDocumentDefaults);

  return (
    <SettingsForm
      key={settings.version}
      canEdit={canEdit}
      initialValues={toValues(settings)}
      toBody={(values) => ({
        expectedVersion: settings.version,
        taxInclusivePricing: values.taxInclusivePricing,
        roundOff: { enabled: values.roundOffEnabled, ledgerId: values.ledgerId?.id ?? null },
        defaultPaymentTermsDays: Number(values.defaultPaymentTermsDays),
      })}
      onSubmit={section.save}
      notice={section.notice}
      sections={[
        {
          title: t('settings:documents.section.pricing'),
          columns: 1,
          fields: [
            { name: 'taxInclusivePricing', type: 'checkbox', label: t('settings:documents.taxInclusive.label'), hint: t('settings:documents.taxInclusive.hint') },
            { name: 'roundOffEnabled', type: 'checkbox', label: t('settings:documents.roundOff.label'), hint: t('settings:documents.roundOff.hint') },
            {
              name: 'ledgerId',
              type: 'custom',
              label: t('settings:documents.roundOffLedger.label'),
              hint: t('settings:documents.roundOffLedger.hint'),
              required: true,
              show: (values) => values.roundOffEnabled,
              render: ({ value, onChange, disabled }) => (
                <LedgerCombobox
                  value={value as LedgerOption | null}
                  onChange={onChange}
                  disabled={disabled || !canEdit}
                  clearable
                  placeholder={t('settings:documents.roundOffLedger.placeholder')}
                />
              ),
            },
          ],
        },
        {
          title: t('settings:documents.section.terms'),
          fields: [
            {
              name: 'defaultPaymentTermsDays',
              type: 'number',
              label: t('settings:documents.paymentTerms.label'),
              hint: t('settings:documents.paymentTerms.hint'),
              required: true,
              validation: { max: 365 },
            },
          ],
        },
      ]}
    />
  );
}
