import type { TdsSettingsView } from '@books/shared';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { useSaveTdsSettings } from '../../../entities/tds/index.js';
import { translateApiError, useTdsTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, FormField, Input, SectionCard, toast } from '../../../shared/ui/index.js';

/** Who deducts: the TAN and the person who signs the return. Render with `key={settings.version}` so a save or reload resets it. */
export function EditTdsSettingsCard({ settings, canEdit }: { settings: TdsSettingsView; canEdit: boolean }) {
  const { t } = useTdsTranslation();
  const save = useSaveTdsSettings();
  const [tan, setTan] = useState(settings.tan ?? '');
  const [name, setName] = useState(settings.responsibleName ?? '');
  const [designation, setDesignation] = useState(settings.responsibleDesignation ?? '');
  const tanOk = tan === '' || /^[A-Z]{4}\d{5}[A-Z]$/.test(tan);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!tanOk) return;
    try {
      await save.mutateAsync({ tan: tan || null, responsibleName: name.trim() || null, responsibleDesignation: designation.trim() || null, expectedVersion: settings.version });
      toast({ tone: 'success', title: t('tds:settings.saved') });
    } catch {
      // shown through save.error
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      <SectionCard title={t('tds:settings.card')} description={t('tds:settings.cardHint')}>
        <div className="flex flex-col gap-4">
          {save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
          <FormField label={t('tds:settings.tan')} hint={t('tds:settings.tanHint')} {...(tanOk ? {} : { error: t('tds:settings.tanError') })}>
            <Input value={tan} maxLength={10} disabled={!canEdit} onChange={(e) => setTan(e.target.value.trim().toUpperCase())} />
          </FormField>
          <FormField label={t('tds:settings.name')}>
            <Input value={name} maxLength={120} disabled={!canEdit} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={t('tds:settings.designation')}>
            <Input value={designation} maxLength={120} disabled={!canEdit} onChange={(e) => setDesignation(e.target.value)} />
          </FormField>
          {canEdit ? (
            <div className="flex justify-end">
              <Button type="submit" loading={save.isPending} disabled={!tanOk}>
                {t('tds:settings.save')}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-text-muted">{t('tds:settings.readOnly')}</p>
          )}
        </div>
      </SectionCard>
    </form>
  );
}
