import { I18nextProvider } from 'react-i18next';

import { TEST_BRAND } from './testBrand.js';
import { i18n, initI18n } from '../i18n/index.js';

/** Loads the real English copy, so a test finds controls by the words people see. Call it in `beforeAll`. */
export async function loadCopyForTest(...namespaces: string[]): Promise<void> {
  if (!i18n.isInitialized) await initI18n({ brand: TEST_BRAND });
  await i18n.changeLanguage('en');
  await i18n.loadNamespaces(namespaces);
}

export { I18nextProvider, i18n };
