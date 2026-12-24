import type { ReactNode } from 'react';
import { Suspense, useMemo } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';

import { TestProviders } from './renderTestUtils.js';
import { buildUiText, formRuntime, i18n } from '../i18n/index.js';
import { FormRuntimeProvider, UiTextProvider } from '../ui/index.js';

/** The real English text for shared components too (`Loading`, `Close`), as `I18nProvider` supplies it in the app. */
function UiText({ children }: { children: ReactNode }) {
  const { t } = useTranslation('ui');
  const value = useMemo(() => buildUiText(t), [t]);
  return (
    <UiTextProvider value={value}>
      <FormRuntimeProvider value={formRuntime}>{children}</FormRuntimeProvider>
    </UiTextProvider>
  );
}

/** `TestProviders` with translations; pair with `loadTestStrings`. */
export function TranslatedTestProviders({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <Suspense fallback={null}>
        <UiText>
          <TestProviders>{children}</TestProviders>
        </UiText>
      </Suspense>
    </I18nextProvider>
  );
}
