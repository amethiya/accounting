import { installBrandStylesheet } from '@books/theme/core';
import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router-dom';

import { App } from './App.js';
import { brand } from '../shared/config/brand.js';
import { parsePath } from '../shared/config/routes.js';
import { createI18n } from '../shared/i18n/create.js';
import { loadBundle } from '../shared/i18n/load.js';

import '@fontsource-variable/figtree';
import '@fontsource-variable/inter';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element "#root" not found.');

// A prerendered page already carries the brand's colours in its <head>; `vite dev` does not.
if (!document.getElementById('brand-theme')) installBrandStylesheet(brand, document);

const { locale } = parsePath(window.location.pathname);
void loadBundle(locale).then((bundle) => {
  const app = (
    <StrictMode>
      <I18nextProvider i18n={createI18n(locale, bundle)}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </I18nextProvider>
    </StrictMode>
  );
  if (root.firstElementChild) hydrateRoot(root, app);
  else {
    document.documentElement.lang = locale;
    createRoot(root).render(app);
  }
});
