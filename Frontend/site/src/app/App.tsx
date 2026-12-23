import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, Route, Routes, useLocation } from 'react-router-dom';

import { AboutPage } from '../pages/AboutPage.js';
import { AccountantsPage } from '../pages/AccountantsPage.js';
import { ContactPage } from '../pages/ContactPage.js';
import { FeaturesPage } from '../pages/FeaturesPage.js';
import { HomePage } from '../pages/HomePage.js';
import { HowPage } from '../pages/HowPage.js';
import { LegalPage } from '../pages/LegalPage.js';
import { NotFoundPage } from '../pages/NotFoundPage.js';
import { PricingPage } from '../pages/PricingPage.js';
import { DEFAULT_LOCALE, LOCALES, PAGE_IDS, PAGES } from '../shared/config/routes.js';
import type { PageId } from '../shared/config/routes.js';
import { useLocale } from '../shared/lib/useLocale.js';
import { SiteFooter } from '../widgets/site-footer/SiteFooter.js';
import { SiteHeader } from '../widgets/site-header/SiteHeader.js';

const ELEMENTS: Record<PageId, JSX.Element> = {
  home: <HomePage />,
  features: <FeaturesPage />,
  how: <HowPage />,
  accountants: <AccountantsPage />,
  pricing: <PricingPage />,
  about: <AboutPage />,
  contact: <ContactPage />,
  privacy: <LegalPage key="privacy" doc="privacy" />,
  terms: <LegalPage key="terms" doc="terms" />,
};

function Layout() {
  const { pathname } = useLocation();
  const { t } = useTranslation(['pages', 'common']);
  const { page } = useLocale();
  // Prerendering already set both for the first page; this covers moving between pages.
  useEffect(() => {
    document.title = page ? t(`pages:meta.${page}.title`) : t('common:notFound.title');
  }, [page, t]);
  useEffect(() => {
    // `void`: newer browsers return a promise here, which must not become the effect's clean-up.
    void window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="outline-none">
        <Outlet />
      </main>
      <SiteFooter />
    </>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {LOCALES.map((locale) => (
          <Route key={locale} path={locale === DEFAULT_LOCALE ? '/' : `/${locale}`}>
            {PAGE_IDS.map((id) => (id === 'home' ? <Route key={id} index element={ELEMENTS[id]} /> : <Route key={id} path={PAGES[id].slice(1)} element={ELEMENTS[id]} />))}
          </Route>
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
