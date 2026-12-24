import { enabledLocales, setLocale, useAppTranslation } from '../../shared/i18n/index.js';
import type { LocaleCode } from '../../shared/i18n/index.js';
import { Select } from '../../shared/ui/index.js';

/**
 * A compact language picker for pages with no user menu (the login card footer). Hidden
 * when only one locale is enabled.
 */
export function LanguageSelect() {
  const { t, i18n } = useAppTranslation('common');
  const locales = enabledLocales();
  if (locales.length < 2) return null;

  return (
    <Select
      aria-label={t('language.label')}
      className="h-8 w-auto min-w-[8rem] text-sm"
      value={i18n.language}
      onValueChange={(code) => void setLocale(code as LocaleCode)}
      options={locales.map((locale) => ({ value: locale.code, label: locale.nativeName }))}
    />
  );
}
