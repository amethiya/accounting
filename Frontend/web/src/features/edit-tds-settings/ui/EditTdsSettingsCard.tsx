import type { TdsSettingsView } from '@books/shared';

import { useSaveTdsSettings } from '../../../entities/tds/index.js';
import { useTdsTranslation } from '../../../shared/i18n/index.js';
import { Form, SectionCard, toast } from '../../../shared/ui/index.js';

/** Who deducts: the TAN and the person who signs the return. Render with `key={settings.version}` so a save or reload resets it. */
export function EditTdsSettingsCard({ settings, canEdit }: { settings: TdsSettingsView; canEdit: boolean }) {
  const { t } = useTdsTranslation();
  const save = useSaveTdsSettings();
  return (
    <SectionCard title={t('tds:settings.card')} description={t('tds:settings.cardHint')}>
      <Form
        columns={1}
        readOnly={!canEdit}
        submitLabel={t('tds:settings.save')}
        initialValues={{ tan: settings.tan ?? '', responsibleName: settings.responsibleName ?? '', responsibleDesignation: settings.responsibleDesignation ?? '' }}
        toBody={(values) => ({
          expectedVersion: settings.version,
          tan: values.tan.trim() || null,
          responsibleName: values.responsibleName.trim() || null,
          responsibleDesignation: values.responsibleDesignation.trim() || null,
        })}
        onSubmit={async (body: Parameters<typeof save.mutateAsync>[0]) => {
          await save.mutateAsync(body);
          toast({ tone: 'success', title: t('tds:settings.saved') });
        }}
        fields={[
          {
            name: 'tan',
            type: 'text',
            label: t('tds:settings.tan'),
            hint: t('tds:settings.tanHint'),
            uppercase: true,
            validation: { maxLength: 10, pattern: /^[A-Z]{4}\d{5}[A-Z]$/, message: t('tds:settings.tanError') },
          },
          { name: 'responsibleName', type: 'text', label: t('tds:settings.name'), validation: { maxLength: 120 } },
          { name: 'responsibleDesignation', type: 'text', label: t('tds:settings.designation'), validation: { maxLength: 120 } },
        ]}
      >
        {() => (canEdit ? null : <p className="text-sm text-text-muted">{t('tds:settings.readOnly')}</p>)}
      </Form>
    </SectionCard>
  );
}
