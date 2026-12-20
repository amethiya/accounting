import { localeCode } from '@books/shared';
import type { SettingsView } from '@books/shared';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import {
  SectionFooter,
  SettingsFormCard,
  SettingsConflictNotice,
  bannerError,
  serverFieldText,
  useSectionSave,
} from '../../../entities/company-settings/index.js';
import { putGeneral } from '../../../shared/api/settings.js';
import { SUPPORTED_LOCALES, translateApiError, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, FormField, Select } from '../../../shared/ui/index.js';

export interface EditCompanyLanguageFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

/** The language of the company's documents and the default for members who have not chosen their own (plan section 6, Q-LANG-05 A). */
export function EditCompanyLanguageForm({ settings, canEdit }: EditCompanyLanguageFormProps) {
  const { t } = useSettingsTranslation();
  const [value, setValue] = useState<string>(settings.general.defaultLocale);
  const saver = useSectionSave(putGeneral, t('settings:toast.saved'));

  useEffect(() => {
    setValue(settings.general.defaultLocale);
  }, [settings]);

  // Endonyms are data, not translated (T-0501 B): a language shows in its own script.
  const options = localeCode.options.map((code) => ({
    value: code,
    label: SUPPORTED_LOCALES.find((l) => l.code === code)?.nativeName ?? code,
  }));
  const dirty = value !== settings.general.defaultLocale;
  const banner = bannerError(saver.error, [], ['defaultLocale']);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await saver.save({ expectedVersion: settings.version, defaultLocale: value as (typeof localeCode.options)[number] });
  }

  return (
    <SettingsFormCard
      onSubmit={(e) => void submit(e)}
      notices={
        <>
          {saver.conflict ? <SettingsConflictNotice onReload={() => void saver.reload()} reloading={saver.reloading} /> : null}
          {banner ? <Alert tone="danger" title={translateApiError(banner)} /> : null}
        </>
      }
      footer={<SectionFooter busy={saver.busy} readOnly={!canEdit} disabled={!dirty} dirty={dirty} />}
    >
      <FormField
        id="settings-defaultLocale"
        label={t('settings:language.label')}
        hint={t('settings:language.hint')}
        {...withDefined('error', serverFieldText(saver.error, ['defaultLocale']))}
      >
        <Select
          options={options}
          value={value}
          disabled={!canEdit}
          onValueChange={(v) => {
            saver.clearError();
            setValue(v);
          }}
          aria-label={t('settings:language.label')}
        />
      </FormField>
    </SettingsFormCard>
  );
}
