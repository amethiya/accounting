import { GST_AATO_BANDS, GST_ITC_BASES, GST_RETURN_FREQUENCIES } from '@books/shared';
import type { GstSettingsView } from '@books/shared';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import { useGstSettings, useSaveGstSettings } from '../../../entities/gst/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { enumLabel, translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, RadioCards, SectionCard, StatusChip, toast } from '../../../shared/ui/index.js';

interface Values {
  returnFrequency: GstSettingsView['returnFrequency'];
  aatoBand: GstSettingsView['aatoBand'];
  itcBasis: GstSettingsView['itcBasis'];
}

const toValues = (s: GstSettingsView): Values => ({ returnFrequency: s.returnFrequency, aatoBand: s.aatoBand, itcBasis: s.itcBasis });

export interface EditGstSettingsCardsProps {
  settings: GstSettingsView;
  canEdit: boolean;
}

/** Filing and Input tax credit cards (T-1911 D4): one save sends `expectedVersion`; a stale version offers Reload. */
export function EditGstSettingsCards({ settings, canEdit }: EditGstSettingsCardsProps) {
  const { t } = useGstTranslation();
  const [values, setValues] = useState<Values>(() => toValues(settings));
  const save = useSaveGstSettings();
  const query = useGstSettings();

  useEffect(() => {
    setValues(toValues(settings));
  }, [settings]);

  const dirty = JSON.stringify(values) !== JSON.stringify(toValues(settings));
  const conflict = save.error instanceof ApiError && save.error.reason === 'GST_SETTINGS_VERSION_CONFLICT';
  const otherError = save.error && !conflict ? translateApiError(save.error) : null;

  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    save.reset();
    setValues((current) => ({ ...current, [key]: value }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canEdit || !dirty) return;
    try {
      await save.mutateAsync({ ...values, expectedVersion: settings.version });
      toast({ tone: 'success', title: t('gst:settings.saved') });
    } catch {
      // shown through save.error
    }
  }

  async function reload() {
    await query.refetch();
    save.reset();
  }

  const radioOptions = <V extends string>(name: 'gstReturnFrequency' | 'gstAatoBand' | 'gstItcBasis', all: readonly V[]) =>
    all.map((value) => ({ value, label: enumLabel(t, name, value as never) }));

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-6" noValidate>
      {conflict ? (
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
      ) : null}
      {otherError ? <Alert tone="danger" title={otherError} /> : null}

      <SectionCard title={t('gst:settings.filing.title')} description={t('gst:settings.filing.description')} id="filing">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-text">{t('gst:settings.filing.frequency')}</p>
            <RadioCards
              aria-label={t('gst:settings.filing.frequency')}
              options={radioOptions('gstReturnFrequency', GST_RETURN_FREQUENCIES).map((o) => ({ ...o, disabled: !canEdit }))}
              value={values.returnFrequency}
              onValueChange={(v) => set('returnFrequency', v as Values['returnFrequency'])}
              columns={2}
            />
            <p className="text-sm text-text-muted">{t('gst:settings.filing.frequencyHelp')}</p>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-text">{t('gst:settings.filing.band')}</p>
            <RadioCards
              aria-label={t('gst:settings.filing.band')}
              options={radioOptions('gstAatoBand', GST_AATO_BANDS).map((o) => ({ ...o, disabled: !canEdit }))}
              value={values.aatoBand}
              onValueChange={(v) => set('aatoBand', v as Values['aatoBand'])}
              columns={2}
            />
            <p className="text-sm text-text-muted">{t('gst:settings.filing.bandHelp')}</p>
          </div>
        </div>
      </SectionCard>

      <SectionCard title={t('gst:settings.itc.title')} description={t('gst:settings.itc.description')} id="itc">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text">{t('gst:settings.itc.basis')}</p>
          <RadioCards
            aria-label={t('gst:settings.itc.basis')}
            options={radioOptions('gstItcBasis', GST_ITC_BASES).map((o) => ({ ...o, disabled: !canEdit }))}
            value={values.itcBasis}
            onValueChange={(v) => set('itcBasis', v as Values['itcBasis'])}
            columns={2}
          />
          <p className="text-sm text-text-muted">{t('gst:settings.itc.help')}</p>
        </div>
      </SectionCard>

      {canEdit ? (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-h-6" aria-live="polite">
            {dirty ? <StatusChip tone="warning">{t('gst:settings.unsaved')}</StatusChip> : null}
          </div>
          <Button type="submit" loading={save.isPending} disabled={!dirty}>
            {t('gst:settings.save')}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-text-muted">{t('gst:settings.readOnly')}</p>
      )}
    </form>
  );
}
