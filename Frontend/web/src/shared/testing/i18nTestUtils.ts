import resourcesToBackend from 'i18next-resources-to-backend';

import { i18n } from '../i18n/instance.js';

/** Test-only: the portal's instance with the real English texts, loaded before the first render, so a test reads what a user reads. */
export async function initTestI18n(namespaces: readonly string[]): Promise<typeof i18n> {
  if (!i18n.isInitialized) {
    await i18n.use(resourcesToBackend((language: string, namespace: string) => import(`../i18n/locales/${language}/${namespace}.json`))).init({
      lng: 'en',
      fallbackLng: 'en',
      defaultNS: 'common',
      ns: [...namespaces],
      load: 'currentOnly',
      returnNull: false,
      interpolation: { escapeValue: false },
    });
  }
  await i18n.loadNamespaces([...namespaces]);
  return i18n;
}
