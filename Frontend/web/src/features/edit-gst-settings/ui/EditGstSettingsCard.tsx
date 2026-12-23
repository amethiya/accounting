import { GST_AATO_BANDS, GST_ITC_BASES, GST_RETURN_FREQUENCIES } from '@books/shared';
import type { GstSettingsView } from '@books/shared';
import { useState } from 'react';

import { SettingsForm } from '../../../entities/company-settings/index.js';
import { useGstSettings, useSaveGstSettings } from '../../../entities/gst/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { enumLabel, useGstTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, toast } from '../../../shared/ui/index.js';

export interface EditGstSettingsCardsProps {
  settings: GstSettingsView;
  canEdit: boolean;
}

/** Filing and input tax credit (T-1911 D4): one save sends `expectedVersion`; a stale version offers Reload. */
export function EditGstSettingsCards({ settings, canEdit }: EditGstSettingsCardsProps) {
  const { t } = useGstTranslation();
  const save = useSaveGstSettings();
  const query = useGstSettings();
  const [conflict, setConflict] = useState(false);

  async function submit(body: Parameters<typeof save.mutateAsync>[0]) {
    setConflict(false);
    try {
      await save.mutateAsync(body);
      toast({ tone: 'success', title: t('gst:settings.saved') });
    } catch (error) {
      if (!(error instanceof ApiError && error.reason === 'GST_SETTINGS_VERSION_CONFLICT')) throw error;
      setConflict(true);
    }
  }

  async function reload() {
    await query.refetch();
    setConflict(false);
  }

  const choices = <V extends string>(name: 'gstReturnFrequency' | 'gstAatoBand' | 'gstItcBasis', all: readonly V[]) =>
    all.map((value) => ({ value, label: enumLabel(t, name, value as never) }));

  return (
    <SettingsForm
      key={settings.version}
      canEdit={canEdit}
      saveLabel={t('gst:settings.save')}
      initialValues={{ returnFrequency: settings.returnFrequency, aatoBand: settings.aatoBand, itcBasis: settings.itcBasis }}
      toBody={(values) => ({ ...values, expectedVersion: settings.version })}
      onSubmit={submit}
      notice={
        conflict ? (
          <Alert
            tone="warning"
            title={t('gst:settings.conflict.title')}
            description={
              <span className="flex flex-col items-start gap-2">
                <span>{t('gst:settings.conflict.description')}</span>
                <Button type="button" size="sm" variant="secondary" loading={query.isFetching} onClick={() => void reload()}>
                  {t('gst:settings.conflict.reload')}
                </Button>
              </span>
            }
          />
        ) : null
      }
      sections={[
        {
          title: t('gst:settings.filing.title'),
          description: t('gst:settings.filing.description'),
          columns: 1,
          fields: [
            {
              name: 'returnFrequency',
              type: 'radioCards',
              label: t('gst:settings.filing.frequency'),
              hint: t('gst:settings.filing.frequencyHelp'),
              options: choices('gstReturnFrequency', GST_RETURN_FREQUENCIES),
              columns: 2,
            },
            {
              name: 'aatoBand',
              type: 'radioCards',
              label: t('gst:settings.filing.band'),
              hint: t('gst:settings.filing.bandHelp'),
              options: choices('gstAatoBand', GST_AATO_BANDS),
              columns: 2,
            },
          ],
        },
        {
          title: t('gst:settings.itc.title'),
          description: t('gst:settings.itc.description'),
          columns: 1,
          fields: [
            {
              name: 'itcBasis',
              type: 'radioCards',
              label: t('gst:settings.itc.basis'),
              hint: t('gst:settings.itc.help'),
              options: choices('gstItcBasis', GST_ITC_BASES),
              columns: 2,
            },
          ],
        },
      ]}
    />
  );
}
