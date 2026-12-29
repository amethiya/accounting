import { installBrandStylesheet } from '@books/theme';
import { withColorCombination } from '@books/theme/palette';

import type { RuntimeBrand } from './runtimeBrand.js';
import { resolveBrandAssetUrl } from '../../shared/api/brand.js';
import { applyBrandStrings } from '../../shared/i18n/brandStrings.js';
import { i18n, syncDocument } from '../../shared/i18n/index.js';
import { rememberBrand } from '../../shared/i18n/preference.js';
import { combinationOf } from '../../shared/lib/color-choice.js';
import { useColorChoiceStore } from '../../shared/model/color-choice.store.js';

/** Resolve a brand's relative asset paths against the API origin (T-2311 D5). */
export function withAbsoluteAssets(value: RuntimeBrand): RuntimeBrand {
  return {
    ...value,
    brand: { ...value.brand, logo: resolveBrandAssetUrl(value.brand.logo) },
    meta: { ...value.meta, faviconUrl: value.meta.faviconUrl ? resolveBrandAssetUrl(value.meta.faviconUrl) : null },
  };
}

/** Install the stylesheet, in the colours the person chose if they did, and the tab icon. Safe to call before i18n is ready. */
export function applyBrandVisuals(value: RuntimeBrand): void {
  const chosen = combinationOf(useColorChoiceStore.getState().choice);
  installBrandStylesheet(chosen ? withColorCombination(value.brand, chosen) : value.brand, document);
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = value.meta.faviconUrl ?? value.brand.logo;
}

/** Re-apply brand copy and the product name after i18n is initialised (also on a runtime change). */
export function applyBrandCopy(value: RuntimeBrand): void {
  rememberBrand(value.brand);
  const interpolation = i18n.options.interpolation;
  if (interpolation) interpolation.defaultVariables = { ...interpolation.defaultVariables, productName: value.brand.name };
  const lng = i18n.language;
  if (lng) applyBrandStrings(i18n, value.brand, lng);
  if (lng && lng !== 'en') applyBrandStrings(i18n, value.brand, 'en');
  syncDocument();
}
