export type LocaleCode = 'en' | 'hi' | 'pseudo';

export interface SupportedLocale {
  code: LocaleCode;
  /** The language's own name. Endonyms are data, not translated (T-0501 B). */
  nativeName: string;
  enabled: boolean;
}

/**
 * Locales this portal can show. `hi` is a scaffold (a copy of `en`) until the PO
 * supplies real copy (Q-LANG-03), so it stays hidden unless `VITE_ENABLE_LOCALE_HI`
 * is set. `pseudo` exists only in dev, behind `VITE_I18N_PSEUDO`, to make
 * untranslated strings visible.
 */
export const SUPPORTED_LOCALES: readonly SupportedLocale[] = [
  { code: 'en', nativeName: 'English', enabled: true },
  { code: 'hi', nativeName: 'हिन्दी', enabled: import.meta.env.VITE_ENABLE_LOCALE_HI === 'true' },
  {
    code: 'pseudo',
    nativeName: 'Pseudo',
    enabled: import.meta.env.DEV && import.meta.env.VITE_I18N_PSEUDO === 'true',
  },
];

export const DEFAULT_LOCALE: LocaleCode = 'en';

export function enabledLocales(): SupportedLocale[] {
  return SUPPORTED_LOCALES.filter((locale) => locale.enabled);
}

export function isEnabledLocale(code: string | null | undefined): code is LocaleCode {
  return enabledLocales().some((locale) => locale.code === code);
}
