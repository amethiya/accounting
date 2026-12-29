import { reloadForNewVersion, ToastProvider } from '@books/ui';
import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';

import { I18nFailure } from './app/I18nFailure.js';
import { AuthProvider } from './app/providers/AuthProvider.js';
import { ContextBrandSync } from './app/providers/ContextBrandSync.js';
import { I18nProvider } from './app/providers/I18nProvider.js';
import { QueryProvider } from './app/providers/QueryProvider.js';
import { ThemeProvider } from './app/providers/ThemeProvider.js';
import { AppRouter } from './app/router/router.js';
import { applyBrandVisuals } from './app/theme/applyRuntimeBrand.js';
import {
  brandHost,
  getInstalledBrand,
  initialRuntimeBrand,
  loadRuntimeBrand,
  setInstalledBrand,
  signalI18nReady,
} from './app/theme/loadRuntimeBrand.js';
import { initI18n } from './shared/i18n/index.js';
import { useColorChoiceStore } from './shared/model/color-choice.store.js';
import { syncSystemPreferenceListener } from './shared/model/theme-mode.store.js';
import '@fontsource-variable/figtree';
import '@fontsource-variable/inter';
import './app/styles/index.css';

reloadForNewVersion();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element "#root" not found.');
}

// D1 (T-2312): the cached brand for this host, else the bundled file brand, installed synchronously
// before React renders so there is no flash of unstyled/wrong-brand content (HANDOFF §7.2). Both theme
// modes are installed as a stylesheet keyed on `html[data-theme]` (T-4005 D3).
const host = brandHost();
const installed = initialRuntimeBrand(host);
setInstalledBrand(installed);
applyBrandVisuals(installed);
// T-7003: someone chose other colours; the page changes in place.
useColorChoiceStore.subscribe(() => applyBrandVisuals(getInstalledBrand() ?? installed));
syncSystemPreferenceListener();

const root = createRoot(rootElement);

// Translations load before the first render (`initI18n` sets `<html lang>` and the title).
// The brand request runs in parallel; with a cached brand the page does not wait for it, and on a cold
// visit the wait is capped by the 1.5 s request timeout. API down: the file brand stays.
const remote = loadRuntimeBrand(host);
initI18n({ brand: installed.brand })
  .then(async () => {
    signalI18nReady();
    if (installed.brandId === null) await remote;
    // One quiet retry after render when the first attempt failed (API down, timeout).
    void remote.then((status) => {
      if (status === 'failed') window.setTimeout(() => void loadRuntimeBrand(host), 10_000);
    });
  })
  .then(() => {
    const live = getInstalledBrand() ?? installed;
    root.render(
      <StrictMode>
        <ThemeProvider brand={live.brand} meta={live.meta} host={host}>
          <I18nProvider>
            <QueryProvider>
              <AuthProvider>
                <ContextBrandSync />
                {/* Without this every `toast()` of the portal ("Saved", "That did not work") stays unseen. */}
                <ToastProvider>
                  {/* A namespace not preloaded (auth, dashboard) suspends here on first use. */}
                  <Suspense fallback={null}>
                    <AppRouter />
                  </Suspense>
                </ToastProvider>
              </AuthProvider>
            </QueryProvider>
          </I18nProvider>
        </ThemeProvider>
      </StrictMode>,
    );
  })
  .catch((error: unknown) => {
    console.error('Failed to initialise translations.', error);
    root.render(<I18nFailure />);
  });
