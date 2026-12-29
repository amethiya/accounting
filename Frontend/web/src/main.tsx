import { reloadForNewVersion } from '@books/ui';
import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';

import { I18nFailure } from './app/I18nFailure.js';
import { AuthProvider } from './app/providers/AuthProvider.js';
import { CompanyLanguageSync } from './app/providers/CompanyLanguageSync.js';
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
import { ToastProvider } from './shared/ui/index.js';

import '@fontsource-variable/figtree';
import '@fontsource-variable/inter';
import './app/styles/index.css';

reloadForNewVersion();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element "#root" not found.');
}

// Resolve and install both theme modes synchronously, before React renders
// anything, so there is no flash of unstyled/wrong-brand content (HANDOFF §7.2).
// `installBrandStylesheet` — not `applyBrand` — because this portal is theme-mode
// aware (T-0311 D1): inline `:root` variables would override the
// `html[data-theme="light"|"dark"]` selectors the generated stylesheet relies on.
// `index.html`'s inline script has already set `data-theme` before this file ran,
// so the correct block applies immediately.
const host = brandHost();
// D1: the cached brand for this host, else the bundled file brand (installed synchronously, no flash).
const installed = initialRuntimeBrand(host);
setInstalledBrand(installed);
applyBrandVisuals(installed);
// T-7003: someone chose other colours; the page changes in place.
useColorChoiceStore.subscribe(() => applyBrandVisuals(getInstalledBrand() ?? installed));
// Re-sync the OS-preference listener now that the module graph (and therefore the
// theme-mode store) has loaded — covers the default 'system' preference on first
// load, and every subsequent reload.
syncSystemPreferenceListener();

const root = createRoot(rootElement);

// Translations load before the first render. The document title and `<html lang>` are set
// by `initI18n` (title from `shell:documentTitle`, with the brand name as `{{productName}}`),
// so the brand name still never appears as a literal here (HANDOFF §7.3).
// The brand request starts now, in parallel with the translations. With a cached brand the page does not wait
// for it (it applies in place when it arrives); on a cold visit the wait is capped by the 1.5 s request timeout.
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
                {/* Mounted near the app root (T-0311 WP-D) so `toast()` — called from
                    anywhere, including query mutation callbacks below AuthProvider —
                    always has a mounted <ToastProvider/> to render into. */}
                <CompanyLanguageSync />
                <ContextBrandSync />
                <ToastProvider>
                  {/* A namespace not preloaded (auth, dashboard, ...) suspends here on first use. */}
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
