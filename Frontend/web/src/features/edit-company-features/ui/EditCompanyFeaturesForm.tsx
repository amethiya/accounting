import { findCompanyFeature } from '@books/shared';
import type { CompanyFeatureKey } from '@books/shared';
import type { SettingsView } from '@books/shared';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import {
  SectionFooter,
  SettingsFormCard,
  SettingsConflictNotice,
  bannerError,
  useSectionSave,
} from '../../../entities/company-settings/index.js';
import { putFeatures } from '../../../shared/api/settings.js';
import { enumLabel, translateApiError, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { Alert, Checkbox, FormSection } from '../../../shared/ui/index.js';

export interface EditCompanyFeaturesFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

function toValues(settings: SettingsView): Record<string, boolean> {
  return Object.fromEntries(settings.features.map((f) => [f.key, f.enabled]));
}

/** T-0903 scope: the optional features this company uses. Only features that exist (`available`) are listed. */
export function EditCompanyFeaturesForm({ settings, canEdit }: EditCompanyFeaturesFormProps) {
  const { t } = useSettingsTranslation();
  const [values, setValues] = useState<Record<string, boolean>>(() => toValues(settings));
  const saver = useSectionSave(putFeatures, t('settings:toast.saved'));

  useEffect(() => {
    setValues(toValues(settings));
  }, [settings]);

  const saved = toValues(settings);
  const dirty = settings.features.some((f) => values[f.key] !== saved[f.key]);
  const banner = bannerError(saver.error, [], ['features']);

  async function submit(event: FormEvent) {
    event.preventDefault();
    // Only the toggles that changed are sent; the server leaves the rest as they are.
    await saver.save({
      expectedVersion: settings.version,
      features: settings.features.filter((f) => values[f.key] !== saved[f.key]).map((f) => ({ key: f.key, enabled: values[f.key] === true })),
    });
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
      <FormSection title={t('settings:features.legend')}>
        <fieldset disabled={!canEdit} className="min-w-0">
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {settings.features.map((feature) => (
              <li key={feature.key} className="px-4 py-3">
                <Checkbox
                  label={enumLabel(t, 'companyFeature', feature.key as CompanyFeatureKey)}
                  hint={findCompanyFeature(feature.key)?.default ? t('settings:features.defaultOn') : t('settings:features.defaultOff')}
                  checked={values[feature.key] === true}
                  onChange={(e) => {
                    saver.clearError();
                    setValues((current) => ({ ...current, [feature.key]: e.target.checked }));
                  }}
                />
              </li>
            ))}
          </ul>
        </fieldset>
      </FormSection>
    </SettingsFormCard>
  );
}
