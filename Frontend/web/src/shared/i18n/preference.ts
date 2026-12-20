import type { Brand } from '@books/theme';

import { applyBrandStrings } from './brandStrings.js';
import { i18n } from './instance.js';
import { DEFAULT_LOCALE, isEnabledLocale } from './locales.js';
import type { LocaleCode } from './locales.js';

export const LOCALE_STORAGE_KEY = 'books.web.locale';

let activeBrand: Brand | null = null;

/** Called once by `initI18n`, so `setLocale` can re-apply the brand's copy overrides. */
export function rememberBrand(brand: Brand): void {
  activeBrand = brand;
}

function readStoredLocale(): string | null {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null; // storage blocked (private window): fall through to the next source.
  }
}

/**
 * Where the first language comes from: the user's stored choice, then the brand's
 * `defaultLocale`, then English. A value that names a locale which is not enabled in this
 * build is skipped.
 *
 * M45: the signed-in user's saved preference plugs in ahead of localStorage here.
 * M4: the company's default language plugs in ahead of the brand's.
 */
export function resolveInitialLocale(brand: Brand): LocaleCode {
  const stored = readStoredLocale();
  if (isEnabledLocale(stored)) return stored;
  if (isEnabledLocale(brand.defaultLocale)) return brand.defaultLocale;
  return DEFAULT_LOCALE;
}

/** `<html lang>` value for a locale. Pseudo uses `en-XA`, the standard tag for it. */
export function htmlLang(code: string): string {
  return code === 'pseudo' ? 'en-XA' : code;
}

/** Keeps `<html lang>` and the document title in step with the active language. */
export function syncDocument(): void {
  document.documentElement.lang = htmlLang(i18n.language);
  document.title = i18n.t('shell:documentTitle');
}

/**
 * Switches the UI language in place: no reload, no remount, so a half-filled form keeps
 * its values. Resources and brand copy load first, so the switch itself is one render.
 */
export async function setLocale(code: LocaleCode): Promise<void> {
  if (!isEnabledLocale(code)) return;
  await i18n.loadLanguages(code);
  if (activeBrand) applyBrandStrings(i18n, activeBrand, code);
  await i18n.changeLanguage(code);
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, code);
  } catch {
    // The choice still applies for this session; it just will not survive a reload.
  }
  syncDocument();
}

/**
 * Shows a language without remembering it as the user's own choice: no `localStorage` write.
 * The company's default language uses this (plan section 6: user, then company, then brand,
 * then English), so a company default never masquerades as, or overwrites, a personal choice.
 */
export async function applyDefaultLocale(code: LocaleCode): Promise<void> {
  if (!isEnabledLocale(code) || i18n.language === code) return;
  await i18n.loadLanguages(code);
  if (activeBrand) applyBrandStrings(i18n, activeBrand, code);
  await i18n.changeLanguage(code);
  syncDocument();
}
