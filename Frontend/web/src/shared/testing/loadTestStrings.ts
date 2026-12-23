import { TEST_BRAND } from './testBrand.js';
import { initI18n } from '../i18n/init.js';
import { i18n } from '../i18n/instance.js';

/** Call in `beforeAll`: loads the real English strings, so a test reads the screen the way a person does. */
export async function loadTestStrings(...namespaces: string[]): Promise<void> {
  await initI18n({ brand: TEST_BRAND });
  await i18n.loadNamespaces(namespaces);
}
