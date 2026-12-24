import { BRAND_FONTS, BRAND_RADII } from '@books/shared';
import type { BrandAssetKind, BrandDetail } from '@books/shared';
import { BRAND_STRING_KEYS } from '@books/theme/core';
import { useState } from 'react';

import { BRAND_COPY_LOCALES, fontIdOf } from '../../entities/brand/index.js';
import type { BrandCopyLocale, BrandDraft } from '../../entities/brand/index.js';
import { BrandAssetField } from '../../features/upload-brand-asset/index.js';
import { resolveBrandAssetUrl } from '../../shared/api/brand.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Checkbox, FormField, Input, SectionCard, SegmentedControl, Select, Textarea } from '../../shared/ui/index.js';

export type DraftErrors = Partial<Record<'name' | 'emailSenderName' | 'supportEmail' | 'supportUrl', string>>;

export interface SectionProps {
  draft: BrandDraft;
  update: (patch: Partial<BrandDraft>) => void;
  errors: DraftErrors;
}

/** Name, logo, favicon, font and corner radius. */
export function IdentitySection({
  draft,
  update,
  errors,
  detail,
  dirty,
  onAssetUpdated,
}: SectionProps & { detail: BrandDetail; dirty: boolean; onAssetUpdated: (d: BrandDetail) => void }) {
  const { t } = useAppTranslation('branding');
  const asset = (kind: BrandAssetKind, previewUrl: string | null, hasUpload: boolean) => (
    <BrandAssetField
      brandId={detail.id}
      kind={kind}
      previewUrl={previewUrl}
      hasUpload={hasUpload}
      disabled={dirty}
      disabledReason={t('saveFirst')}
      onUpdated={onAssetUpdated}
    />
  );
  const logoField = asset('logo', draft.logo ? resolveBrandAssetUrl(draft.logo) : null, detail.hasLogoUpload);
  const faviconField = asset('favicon', detail.faviconUrl ? resolveBrandAssetUrl(detail.faviconUrl) : null, detail.hasFaviconUpload);
  return (
    <SectionCard title={t('identity.title')} description={t('identity.description')}>
      <div className="flex flex-col gap-5">
        <FormField label={t('identity.name')} required {...(errors.name ? { error: errors.name } : {})}>
          <Input value={draft.name} maxLength={200} onChange={(e) => update({ name: e.target.value })} />
        </FormField>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {logoField}
          {faviconField}
        </div>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <FormField label={t('identity.font')} hint={t('identity.fontHint')}>
            <Select
              value={fontIdOf(draft.fontFamily)}
              onValueChange={(id) => update({ fontFamily: BRAND_FONTS[id as keyof typeof BRAND_FONTS].css })}
              options={Object.values(BRAND_FONTS).map((f) => ({ value: f.id, label: t(`identity.fonts.${f.id}`) }))}
            />
          </FormField>
          <FormField label={t('identity.radius')} hint={t('identity.radiusHint')}>
            <Select value={draft.radius} onValueChange={(radius) => update({ radius })} options={BRAND_RADII.map((r) => ({ value: r, label: r }))} />
          </FormField>
        </div>
      </div>
    </SectionCard>
  );
}

/** The copy overrides per language (`BRAND_STRING_KEYS`, at most 300 characters each; empty means the default copy). */
export function LoginCopySection({ draft, update }: Pick<SectionProps, 'draft' | 'update'>) {
  const { t } = useAppTranslation('branding');
  const [locale, setLocale] = useState<BrandCopyLocale>('en');
  const bundle = draft.strings[locale] ?? {};
  const set = (key: (typeof BRAND_STRING_KEYS)[number], value: string) =>
    update({ strings: { ...draft.strings, [locale]: { ...bundle, [key]: value } } });
  return (
    <SectionCard title={t('copy.title')} description={t('copy.description')}>
      <div className="flex flex-col gap-4">
        <SegmentedControl
          aria-label={t('copy.language')}
          value={locale}
          onValueChange={(v) => setLocale(v as BrandCopyLocale)}
          options={BRAND_COPY_LOCALES.map((l) => ({ value: l, label: t(`copy.locales.${l}`) }))}
        />
        {BRAND_STRING_KEYS.map((key) => (
          <FormField key={key} label={t(`copy.keys.${key}`)}>
            <Input
              value={bundle[key] ?? ''}
              maxLength={300}
              placeholder={t(`preview.defaults.${key}`, { lng: locale })}
              onChange={(e) => set(key, e.target.value)}
            />
          </FormField>
        ))}
        <p className="text-xs text-text-muted">{t('copy.placeholderNote', { productName: '{{productName}}' })}</p>
      </div>
    </SectionCard>
  );
}

export function SupportSection({ draft, update, errors }: SectionProps) {
  const { t } = useAppTranslation('branding');
  return (
    <SectionCard title={t('support.title')} description={t('support.description')}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FormField label={t('support.email')} {...(errors.supportEmail ? { error: errors.supportEmail } : {})}>
          <Input type="email" value={draft.supportEmail} maxLength={254} onChange={(e) => update({ supportEmail: e.target.value })} />
        </FormField>
        <FormField label={t('support.phone')}>
          <Input type="tel" value={draft.supportPhone} maxLength={30} onChange={(e) => update({ supportPhone: e.target.value })} />
        </FormField>
        <FormField label={t('support.url')} className="md:col-span-2" {...(errors.supportUrl ? { error: errors.supportUrl } : {})}>
          <Input type="url" value={draft.supportUrl} maxLength={300} onChange={(e) => update({ supportUrl: e.target.value })} />
        </FormField>
      </div>
    </SectionCard>
  );
}

export function EmailSection({ draft, update, errors }: SectionProps) {
  const { t } = useAppTranslation('branding');
  return (
    <SectionCard title={t('email.title')} description={t('email.description')}>
      <div className="flex flex-col gap-4">
        <FormField label={t('email.senderName')} required {...(errors.emailSenderName ? { error: errors.emailSenderName } : {})}>
          <Input value={draft.emailSenderName} maxLength={100} onChange={(e) => update({ emailSenderName: e.target.value })} />
        </FormField>
        <FormField label={t('email.footer')} hint={t('email.footerHint')}>
          <Textarea rows={3} value={draft.emailFooter} maxLength={1000} onChange={(e) => update({ emailFooter: e.target.value })} />
        </FormField>
      </div>
    </SectionCard>
  );
}

export function DocumentsSection({ draft, update }: Pick<SectionProps, 'draft' | 'update'>) {
  const { t } = useAppTranslation('branding');
  return (
    <SectionCard title={t('documents.title')} description={t('documents.description')}>
      <FormField label={t('documents.pdfFooter')} hint={t('documents.pdfFooterHint')}>
        <Input value={draft.pdfFooter} maxLength={300} onChange={(e) => update({ pdfFooter: e.target.value })} />
      </FormField>
    </SectionCard>
  );
}

/** "Powered by" switch. Platform staff only: a commercial lever (Q-WL-05). */
export function AttributionSection({ draft, update, platformName }: Pick<SectionProps, 'draft' | 'update'> & { platformName: string }) {
  const { t } = useAppTranslation('branding');
  return (
    <SectionCard title={t('attribution.title')} description={t('attribution.description')}>
      <Checkbox
        checked={draft.showPoweredBy}
        onChange={(e) => update({ showPoweredBy: e.target.checked })}
        label={t('attribution.label', { platformName })}
        hint={t('attribution.hint')}
      />
    </SectionCard>
  );
}
