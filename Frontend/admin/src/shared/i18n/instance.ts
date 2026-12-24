import { createInstance } from 'i18next';
import type { i18n as I18nInstance } from 'i18next';

/**
 * The portal's single i18next instance (T-0501 B). Created here without any React
 * import so non-React code (the API error mapper) can translate too; React reaches
 * it through `I18nextProvider` in `app/providers/I18nProvider.tsx`.
 */
export const i18n: I18nInstance = createInstance();
