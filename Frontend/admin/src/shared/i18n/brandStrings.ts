import type { BrandStringKey } from '@books/theme';
import type { Brand } from '@books/theme';
import type { i18n as I18n } from 'i18next';

import { pseudoLocalize } from './pseudo.js';

/**
 * Merges the brand file's copy overrides over the `brand` namespace (T-0501 D5, E).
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
  i18n.addResourceBundle(lng, 'brand', bundle, true, true);
}
