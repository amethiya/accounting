import { toThemeStylesheet } from '@books/theme/core';
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { StaticRouter } from 'react-router-dom/server';

import { App } from './App.js';
import { brand } from '../shared/config/brand.js';
import { SITE_URL } from '../shared/config/env.js';
import { DEFAULT_LOCALE, LOCALES, PAGE_IDS, parsePath, pathFor } from '../shared/config/routes.js';
import { createI18n } from '../shared/i18n/create.js';
import { loadBundle } from '../shared/i18n/load.js';

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const paths: string[] = LOCALES.flatMap((locale) => PAGE_IDS.map((id) => pathFor(id, locale)));

/** Called by scripts/prerender.mjs for every path, and once for a path that does not exist (404.html). */
export async function render(path: string): Promise<{ lang: string; head: string; body: string }> {
  const { locale, page } = parsePath(path);
  const i18n = createI18n(locale, await loadBundle(locale));
  const t = i18n.getFixedT(locale, ['pages', 'common']);
  const body = renderToString(
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <StaticRouter location={path}>
          <App />
        </StaticRouter>
      </I18nextProvider>
    </StrictMode>,
  );

  const title = escape(page ? t(`pages:meta.${page}.title`) : t('common:notFound.title'));
  const head = [`<title>${title}</title>`, `<style id="brand-theme">${toThemeStylesheet(brand)}</style>`];
  if (page) {
    const description = escape(t(`pages:meta.${page}.description`));
    const url = SITE_URL + pathFor(page, locale);
    head.push(
      `<meta name="description" content="${description}" />`,
      `<link rel="canonical" href="${url}" />`,
      ...LOCALES.map((l) => `<link rel="alternate" hreflang="${l}" href="${SITE_URL}${pathFor(page, l)}" />`),
      `<link rel="alternate" hreflang="x-default" href="${SITE_URL}${pathFor(page, DEFAULT_LOCALE)}" />`,
      '<meta property="og:type" content="website" />',
      `<meta property="og:site_name" content="${escape(brand.name)}" />`,
      `<meta property="og:title" content="${title}" />`,
      `<meta property="og:description" content="${description}" />`,
      `<meta property="og:url" content="${url}" />`,
      `<meta property="og:image" content="${SITE_URL}/screens/social.png" />`,
      '<meta name="twitter:card" content="summary_large_image" />',
    );
    if (page === 'home') {
      const data = {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: brand.name,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description: t('pages:meta.home.description'),
        url,
      };
      head.push(`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
    }
  } else {
    head.push('<meta name="robots" content="noindex" />');
  }
  return { lang: locale, head: head.join('\n    '), body };
}

export const sitemap = (): string =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...paths.map((path) => `  <url><loc>${SITE_URL}${path}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n');

export const robots = (): string => `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`;
