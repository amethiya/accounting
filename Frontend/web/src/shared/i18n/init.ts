import type { Brand } from '@books/theme';
import resourcesToBackend from 'i18next-resources-to-backend';

import { applyBrandStrings } from './brandStrings.js';
import { i18n } from './instance.js';
import { rememberBrand, resolveInitialLocale, syncDocument } from './preference.js';
import { pseudoBundle } from './pseudo.js';
import type { ResourceTree } from './pseudo.js';
import { installZodErrorMap } from './zodErrorMap.js';

/** Namespaces loaded before first render. The rest load when first used. `practice` is here because the topbar's switcher shows its "via" labels on every page. */
export const PRELOAD_NAMESPACES = ['common', 'errors', 'validation', 'ui', 'brand', 'shell', 'practice', 'featureSearch'] as const;

/**
 * Bundles each namespace as its own chunk and loads it through a dynamic `import()`
 * (T-0501 D1). `pseudo` has no files: it is the English bundle run through the
 * pseudo-localiser as it loads.
 */
const loadResource = async (language: string, namespace: string): Promise<ResourceTree> => {
  const source = language === 'pseudo' ? 'en' : language;
  const module = (await import(`./locales/${source}/${namespace}.json`)) as { default: ResourceTree };
  return language === 'pseudo' ? pseudoBundle(module.default) : module.default;
};

export interface InitI18nOptions {
  brand: Brand;
}

/** Initialises the instance, loads the first language and its preload namespaces, applies
 * the brand's copy overrides, and syncs `<html lang>` and the document title. */
export async function initI18n({ brand }: InitI18nOptions): Promise<void> {
  rememberBrand(brand);
  const lng = resolveInitialLocale(brand);
  await i18n.use(resourcesToBackend(loadResource)).init({
    lng,
    fallbackLng: 'en',
    defaultNS: 'common',
    ns: [...PRELOAD_NAMESPACES],
    load: 'currentOnly',
    // A missing key renders the key, never `null`.
    returnNull: false,
    interpolation: {
      escapeValue: false, // React escapes.
      defaultVariables: { productName: brand.name },
    },
    react: { useSuspense: true },
  });
  // The first language's `brand` bundle is in place only after init loaded it.
  applyBrandStrings(i18n, brand, lng);
  if (lng !== 'en') applyBrandStrings(i18n, brand, 'en');
  installZodErrorMap();
  syncDocument();
}

const NAMESPACES = Object.keys(import.meta.glob('./locales/en/*.json')).map((path) => path.slice(path.lastIndexOf('/') + 1, -'.json'.length));

/** Loads the rest of the words after the first screen is up, so a page opened later never waits for them. */
export async function preloadNamespaces(): Promise<void> {
  await i18n.loadNamespaces(NAMESPACES).catch(() => undefined);
}
