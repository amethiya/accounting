import { localeCode } from '@books/shared';
import type { SettingsView } from '@books/shared';

import { SettingsForm, useSectionSave } from '../../../entities/company-settings/index.js';
import { putGeneral } from '../../../shared/api/settings.js';
import { SUPPORTED_LOCALES, useSettingsTranslation } from '../../../shared/i18n/index.js';

export interface EditCompanyLanguageFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

/** The language of the company's documents and the default for members who have not chosen their own (plan section 6, Q-LANG-05 A). */
export function EditCompanyLanguageForm({ settings, canEdit }: EditCompanyLanguageFormProps) {
  const { t } = useSettingsTranslation();
  const section = useSectionSave(putGeneral);

  return (
    <SettingsForm
      key={settings.version}
      canEdit={canEdit}
      initialValues={{ defaultLocale: settings.general.defaultLocale }}
      toBody={(values) => ({ ...values, expectedVersion: settings.version })}
      onSubmit={section.save}
      notice={section.notice}
      fields={[
        {
          name: 'defaultLocale',
          type: 'select',
          label: t('settings:language.label'),
          hint: t('settings:language.hint'),
          // A language shows in its own script, so its name is data and not translated (T-0501 B).
          options: localeCode.options.map((code) => ({ value: code, label: SUPPORTED_LOCALES.find((l) => l.code === code)?.nativeName ?? code })),
        },
      ]}
    />
  );
}
