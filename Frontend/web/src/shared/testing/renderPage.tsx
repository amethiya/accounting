import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { Suspense } from 'react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { LocationProbe } from './LocationProbe.js';
import { i18n } from '../i18n/index.js';
import { TooltipProvider } from '../ui/index.js';

// Every English namespace, bundled: a test needs neither a brand nor lazy loading (that is `initI18n`'s job).
const FILES = import.meta.glob<{ default: Record<string, unknown> }>('../i18n/locales/en/*.json', { eager: true });
const ENGLISH = Object.fromEntries(Object.entries(FILES).map(([path, file]) => [path.replace(/^.*\/(\w+)\.json$/, '$1'), file.default]));

/** Renders one page at `at` with English text, a router and a fresh query cache. */
export async function renderPage(page: ReactNode, path: string, at: string): Promise<void> {
  if (!i18n.isInitialized) await i18n.init({ lng: 'en', fallbackLng: 'en', defaultNS: 'common', resources: { en: ENGLISH }, interpolation: { escapeValue: false } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[at]}>
            <Suspense fallback={null}>
              <Routes>
                <Route path={path} element={page} />
                <Route path="*" element={null} />
              </Routes>
            </Suspense>
            <LocationProbe />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </I18nextProvider>,
  );
}
