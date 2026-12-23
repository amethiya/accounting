import { createInstance } from 'i18next';
import type { i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';

import type { Bundle } from './load.js';
import { brand } from '../config/brand.js';
import type { Locale } from '../config/routes.js';

/** One instance per render, so prerendering two languages never shares state. */
export function createI18n(locale: Locale, bundle: Bundle): i18n {
  const instance = createInstance();
  void instance.use(initReactI18next).init({
    lng: locale,
    fallbackLng: false,
    resources: { [locale]: bundle },
    defaultNS: 'common',
    initImmediate: false,
    returnNull: false,
    interpolation: { escapeValue: false, defaultVariables: { productName: brand.name } },
    react: { useSuspense: false },
  });
  return instance;
}
