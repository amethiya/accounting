import { SHOP_GSTIN_RE, SHOP_PLATFORMS, SHOP_PLATFORM_NAMES } from '@books/shared';
import type { ImportShopMapping, ShopPlatform } from '@books/shared';

import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import { FormField, Input, SectionCard, Select } from '../../../shared/ui/index.js';

const nameOf = (platform: ShopPlatform): string => (platform === 'other' ? '' : SHOP_PLATFORM_NAMES[platform]);

export interface ShopAnswerProps {
  value: ImportShopMapping | null;
  onChange: (next: ImportShopMapping) => void;
  disabled: boolean;
}

/** Which online shop the files are from, and the GSTIN GSTR-1 names it by. */
export function ShopAnswer({ value, onChange, disabled }: ShopAnswerProps) {
  const { t } = useBookImportTranslation();
  const shop = value ?? { platform: 'other' as const, name: '', gstin: null };
  const wrong = shop.gstin !== null && !SHOP_GSTIN_RE.test(shop.gstin);
  return (
    <SectionCard title={t('bookImport:shop.title')} description={t('bookImport:shop.description')} bodyClassName="grid gap-4 md:grid-cols-3">
      <FormField label={t('bookImport:shop.platform')} required>
        <Select
          disabled={disabled}
          value={value?.platform ?? ''}
          placeholder={t('bookImport:match.choose')}
          onValueChange={(next) => {
            const platform = next as ShopPlatform;
            // A name the person typed stays; one the app filled in follows the shop.
            onChange({ ...shop, platform, name: shop.name === '' || shop.name === nameOf(shop.platform) ? nameOf(platform) : shop.name });
          }}
          options={SHOP_PLATFORMS.map((p) => ({ value: p, label: t(`bookImport:upload.source.${p === 'other' ? 'otherShop' : p}`) }))}
        />
      </FormField>
      <FormField label={t('bookImport:shop.name')} hint={t('bookImport:shop.nameHint')} required>
        <Input value={shop.name} maxLength={100} disabled={disabled} onChange={(e) => onChange({ ...shop, name: e.target.value })} />
      </FormField>
      <FormField label={t('bookImport:shop.gstin')} hint={t('bookImport:shop.gstinHint')} {...(wrong ? { error: t('bookImport:shop.gstinInvalid') } : {})}>
        <Input value={shop.gstin ?? ''} maxLength={15} disabled={disabled} onChange={(e) => onChange({ ...shop, gstin: e.target.value.trim().toUpperCase() || null })} />
      </FormField>
    </SectionCard>
  );
}
