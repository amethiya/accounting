import { AI_PRESETS, AI_PROVIDERS, AI_TIERS } from '@books/shared';
import type { AiProvider, AiSettingsBody, AiSettingsView, AiTier } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';

import { AI_SETTINGS_KEY } from './keys.js';
import { saveAiSettings } from '../../../shared/api/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, Card, Form, toast } from '../../../shared/ui/index.js';

const PRICE = /^\d{1,5}(\.\d{1,4})?$/;

const modelValues = (tier: AiTier, model: AiSettingsView['small']) => ({ [`${tier}Name`]: model.name, [`${tier}In`]: model.priceIn, [`${tier}Out`]: model.priceOut }) as Record<`${AiTier}${'Name' | 'In' | 'Out'}`, string>;

function toValues(settings: AiSettingsView) {
  return {
    provider: settings.provider as string,
    baseUrl: settings.baseUrl ?? '',
    monthlyLimit: settings.monthlyLimit,
    companyLimit: settings.companyLimit,
    rupeesPerDollar: settings.rupeesPerDollar,
    ...modelValues('small', settings.small),
    ...modelValues('reading', settings.reading),
  };
}
type Values = ReturnType<typeof toValues>;

/** The AI company, its models and prices, and the limits. Another company has other keys, so the key is asked again. */
export function AiCompanyForm({ settings }: { settings: AiSettingsView }) {
  const { t } = useAppTranslation('ai');
  const queryClient = useQueryClient();
  const canEdit = usePermission('settings.edit');
  const priceRule = { pattern: PRICE, message: t('company.priceWrong') };

  /** Choosing a company fills in its models and printed prices. */
  const derive = (patch: Partial<Values>): Partial<Values> => {
    const next = patch.provider as AiProvider | undefined;
    if (!next || next === 'other') return patch;
    return { ...patch, baseUrl: '', ...modelValues('small', AI_PRESETS[next].small), ...modelValues('reading', AI_PRESETS[next].reading) };
  };

  return (
    <Card className="p-4 pb-0 sm:px-6 sm:pt-6">
      <Form
        actions="bar"
        className="pb-4"
        readOnly={!canEdit}
        submitLabel={t('company.save')}
        initialValues={toValues(settings)}
        derive={derive}
        toBody={(v): AiSettingsBody => ({
          version: settings.version,
          provider: v.provider as AiProvider,
          baseUrl: v.provider === 'other' ? v.baseUrl.trim() : null,
          small: { name: v.smallName.trim(), priceIn: v.smallIn, priceOut: v.smallOut },
          reading: { name: v.readingName.trim(), priceIn: v.readingIn, priceOut: v.readingOut },
          rupeesPerDollar: v.rupeesPerDollar,
          monthlyLimit: v.monthlyLimit,
          companyLimit: v.companyLimit,
        })}
        onSubmit={async (body: AiSettingsBody) => {
          const saved = await saveAiSettings(body);
          toast({ tone: 'success', title: t(settings.keyEnding && !saved.keyEnding ? 'company.savedNewKey' : 'company.saved') });
          queryClient.setQueryData(AI_SETTINGS_KEY, saved);
        }}
        sections={[
          {
            title: t('company.title'),
            description: t('company.description'),
            columns: 1,
            fields: [
              {
                name: 'provider',
                type: 'radioCards',
                label: t('company.label'),
                columns: 2,
                wide: true,
                options: AI_PROVIDERS.map((id) => ({ value: id, label: t(`provider.${id}.name`), description: t(`provider.${id}.text`) })),
              },
              {
                name: 'baseUrl',
                type: 'text',
                label: t('company.address'),
                hint: t('company.addressHint'),
                show: (v) => v.provider === 'other',
                required: (v) => v.provider === 'other',
                validation: { maxLength: 300, pattern: /^\s*https:\/\/\S+$/, message: t('company.addressWrong') },
              },
            ],
            content: ({ values }) => (values.provider !== settings.provider && settings.keyEnding ? <Alert tone="info" title={t('company.newKey')} /> : null),
          },
          {
            title: t('limits.title'),
            description: t('limits.description'),
            columns: 2,
            fields: [
              { name: 'monthlyLimit', type: 'money', label: t('limits.month'), hint: t('limits.monthHint'), required: true },
              { name: 'companyLimit', type: 'money', label: t('limits.customer'), hint: t('limits.customerHint'), required: true },
            ],
          },
          {
            title: t('models.title'),
            description: t('models.description'),
            columns: 3,
            fields: [
              ...AI_TIERS.flatMap((tier) => [
                { name: `${tier}Name` as const, type: 'text' as const, label: t(`models.${tier}`), hint: t(`models.${tier}Hint`), required: true, validation: { maxLength: 200, pattern: /^\s*[\w.:/@-]+\s*$/, message: t('models.nameWrong') } },
                { name: `${tier}In` as const, type: 'decimal' as const, label: t('models.priceIn'), required: true, validation: priceRule },
                { name: `${tier}Out` as const, type: 'decimal' as const, label: t('models.priceOut'), required: true, validation: priceRule },
              ]),
              { name: 'rupeesPerDollar', type: 'money', label: t('models.dollar'), hint: t('models.dollarHint'), required: true },
            ],
          },
        ]}
      />
    </Card>
  );
}
