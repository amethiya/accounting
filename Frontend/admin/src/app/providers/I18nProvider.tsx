import { FormRuntimeProvider, TooltipProvider, UiTextProvider } from '@books/ui';
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';

import { buildUiText, formRuntime, i18n } from '../../shared/i18n/index.js';

function UiTextBridge({ children }: { children: ReactNode }) {
  // `useTranslation` re-renders on `languageChanged`, so the dictionary is rebuilt in step.
  const { t } = useTranslation('ui');
  const value = useMemo(() => buildUiText(t), [t]);
  return (
    <UiTextProvider value={value}>
      <FormRuntimeProvider value={formRuntime}>
        <TooltipProvider>{children}</TooltipProvider>
      </FormRuntimeProvider>
    </UiTextProvider>
  );
}

/** Provides i18next to React and fills `packages/ui`'s text dictionary from the `ui` namespace (T-0501 D4). */
export function I18nProvider({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <UiTextBridge>{children}</UiTextBridge>
    </I18nextProvider>
  );
}
