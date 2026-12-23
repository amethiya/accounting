import { initReactI18next } from 'react-i18next';

import { TEST_BRAND } from './testBrand.js';
import { i18n, initI18n } from '../i18n/index.js';

/** English strings plus the namespaces a screen reads, loaded before it renders. Call in `beforeAll`. */
export async function initTestI18n(...namespaces: string[]): Promise<void> {
  // The app hands React the instance through I18nProvider; tests render without it.
  initReactI18next.init(i18n);
  await initI18n({ brand: TEST_BRAND });
  await i18n.loadNamespaces(namespaces);
}
