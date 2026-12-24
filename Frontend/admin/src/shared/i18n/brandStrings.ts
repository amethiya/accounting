import type { BrandStringKey } from '@books/theme';
import type { Brand } from '@books/theme';
import type { i18n as I18n } from 'i18next';

import { pseudoLocalize } from './pseudo.js';

/** The wording this build ships, per language, kept before a brand first changes it. */
const shipped = new WeakMap<I18n, Map<string, object>>();

function shippedWording(i18n: I18n, lng: string): object {
  const languages = shipped.get(i18n) ?? new Map<string, object>();
  shipped.set(i18n, languages);
  const kept = languages.get(lng);
  if (kept) return kept;
  const now = i18n.getResourceBundle(lng, 'brand') as object | undefined;
  // Not loaded yet: nothing to keep, and nothing of a brand is mixed in either.
  if (now) languages.set(lng, { ...now });
  return now ?? {};
}

/**
 * Merges the brand file's copy overrides over the `brand` namespace (T-0501 D5, E).
 * It starts from the shipped wording, so nothing of the brand shown before is left behind.
 * Called after a language's resources load and before the language becomes active.
 * `pseudo` reads the English overrides, run through the same pseudo-localiser.
 */
export function applyBrandStrings(i18n: I18n, brand: Brand, lng: string): void {
  const source = lng === 'pseudo' ? 'en' : lng;
  const overrides = brand.strings?.[source] ?? {};
  const bundle: Partial<Record<BrandStringKey, string>> =
    lng === 'pseudo'
      ? Object.fromEntries(Object.entries(overrides).map(([k, v]) => [k, pseudoLocalize(v)]))
      : overrides;
  i18n.addResourceBundle(lng, 'brand', { ...shippedWording(i18n, lng), ...bundle }, true, true);
}
