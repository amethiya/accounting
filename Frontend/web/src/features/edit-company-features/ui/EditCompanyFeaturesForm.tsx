import { findCompanyFeature } from '@books/shared';
import type { CompanyFeatureKey, SettingsView } from '@books/shared';

import { SettingsForm, useSectionSave } from '../../../entities/company-settings/index.js';
import { putFeatures } from '../../../shared/api/settings.js';
import { enumLabel, useSettingsTranslation } from '../../../shared/i18n/index.js';

export interface EditCompanyFeaturesFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

/** T-0903 scope: the optional features this company uses. Only features that exist (`available`) are listed. */
export function EditCompanyFeaturesForm({ settings, canEdit }: EditCompanyFeaturesFormProps) {
  const { t } = useSettingsTranslation();
  const section = useSectionSave(putFeatures);
  const saved: Record<string, boolean> = Object.fromEntries(settings.features.map((f) => [f.key, f.enabled]));

  return (
    <SettingsForm
      key={settings.version}
      canEdit={canEdit}
      initialValues={saved}
      // Only the features that changed are sent; the server leaves the rest as they are.
      toBody={(values) => ({
        expectedVersion: settings.version,
        features: settings.features.filter((f) => values[f.key] !== f.enabled).map((f) => ({ key: f.key, enabled: values[f.key] === true })),
      })}
      onSubmit={section.save}
      notice={section.notice}
      sections={[
        {
          title: t('settings:features.legend'),
          columns: 1,
          fields: settings.features.map((feature) => ({
            name: feature.key,
            type: 'checkbox',
            label: enumLabel(t, 'companyFeature', feature.key as CompanyFeatureKey),
            hint: findCompanyFeature(feature.key)?.default ? t('settings:features.defaultOn') : t('settings:features.defaultOff'),
          })),
        },
      ]}
    />
  );
}
