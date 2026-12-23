import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';

import { TestProviders } from './renderTestUtils.js';
import { i18n } from '../i18n/instance.js';

/** `TestProviders` with translations; pair with `loadTestStrings`. */
export function TranslatedTestProviders({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <Suspense fallback={null}>
        <TestProviders>{children}</TestProviders>
      </Suspense>
    </I18nextProvider>
  );
}
