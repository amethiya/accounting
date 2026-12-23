import i18next from 'i18next';
import { expect, it } from 'vitest';

import { applyBrandStrings } from './brandStrings.js';
import { TEST_BRAND } from '../testing/testBrand.js';

it("leaves nothing of the last firm's wording when the brand changes", async () => {
  const i18n = i18next.createInstance();
  await i18n.init({ lng: 'en', resources: { en: { brand: { tagline: 'Shipped line', supportLine: 'Shipped help' } } } });
  applyBrandStrings(i18n, { ...TEST_BRAND, strings: { en: { tagline: 'Sharma line' } } }, 'en');
  expect(i18n.t('brand:tagline')).toBe('Sharma line');
  applyBrandStrings(i18n, { ...TEST_BRAND, strings: { en: { supportLine: 'Gupta help' } } }, 'en');
  expect(i18n.t('brand:tagline')).toBe('Shipped line');
  expect(i18n.t('brand:supportLine')).toBe('Gupta help');
});
