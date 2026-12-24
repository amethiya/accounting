export const LOCALES = ['en', 'hi'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/** Every public page. The prerender step writes one HTML file per page and language, and the sitemap lists them all. */
export const PAGES = {
  home: '/',
  features: '/features',
  how: '/how-it-works',
  accountants: '/accountants',
  pricing: '/pricing',
  about: '/about',
  contact: '/contact',
  privacy: '/privacy',
  terms: '/terms',
} as const;
export type PageId = keyof typeof PAGES;
export const PAGE_IDS = Object.keys(PAGES) as PageId[];

/** English lives at the root and every other language under its own prefix: `/pricing`, `/hi/pricing`. */
export function pathFor(page: PageId, locale: Locale): string {
  const path = PAGES[page];
  if (locale === DEFAULT_LOCALE) return path;
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}

export function parsePath(pathname: string): { locale: Locale; page: PageId | null } {
  const trimmed = pathname.replace(/\/+$/, '') || '/';
  const locale = LOCALES.find((l) => l !== DEFAULT_LOCALE && (trimmed === `/${l}` || trimmed.startsWith(`/${l}/`))) ?? DEFAULT_LOCALE;
  return { locale, page: PAGE_IDS.find((id) => pathFor(id, locale) === trimmed) ?? null };
}
