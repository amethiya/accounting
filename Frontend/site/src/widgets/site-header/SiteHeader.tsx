import { Menu, Moon, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router-dom';

import { WEB_APP_URL } from '../../shared/config/env.js';
import { LOCALES, pathFor } from '../../shared/config/routes.js';
import type { PageId } from '../../shared/config/routes.js';
import { cn } from '../../shared/lib/cn.js';
import { currentTheme, setTheme } from '../../shared/lib/theme.js';
import { useLocale } from '../../shared/lib/useLocale.js';
import { BrandMark } from '../../shared/ui/BrandMark.js';
import { ButtonLink } from '../../shared/ui/ButtonLink.js';

const NAV = ['features', 'how', 'accountants', 'pricing'] as const satisfies readonly PageId[];

function ThemeButton() {
  const { t } = useTranslation('common');
  const flip = () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  // Both icons are in the HTML and CSS shows the right one, so nothing changes when the page wakes up.
  const base = 'h-11 w-11 items-center justify-center rounded-md text-text-muted hover:bg-surface-muted hover:text-text';
  return (
    <>
      <button type="button" onClick={flip} aria-label={t('theme.toDark')} className="only-light">
        <span className={cn('flex', base)}>
          <Moon className="h-5 w-5" aria-hidden="true" />
        </span>
      </button>
      <button type="button" onClick={flip} aria-label={t('theme.toLight')} className="only-dark">
        <span className={cn('flex', base)}>
          <Sun className="h-5 w-5" aria-hidden="true" />
        </span>
      </button>
    </>
  );
}

/** A plain link, not a router link: the other language is its own prerendered page. */
function LanguageLink({ className }: { className?: string }) {
  const { t } = useTranslation('common');
  const { locale, page } = useLocale();
  const other = LOCALES.find((l) => l !== locale) ?? locale;
  return (
    <a
      href={pathFor(page ?? 'home', other)}
      hrefLang={other}
      lang={other}
      className={cn('flex h-11 items-center rounded-md px-3 text-md font-medium text-text-muted hover:bg-surface-muted hover:text-text', className)}
    >
      {t(`language.${other}`)}
    </a>
  );
}

export function SiteHeader() {
  const { t } = useTranslation('common');
  const { to, page } = useLocale();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [page]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const links = NAV.map((id) => (
    <NavLink key={id} to={to(id)} className={({ isActive }) => cn('flex min-h-12 items-center font-medium', isActive ? 'text-text' : 'text-text-muted hover:text-text')}>
      {t(`nav.${id}`)}
    </NavLink>
  ));

  return (
    <header className="sticky top-0 z-sticky border-b border-border bg-surface">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-toast focus:rounded-md focus:bg-surface focus:px-4 focus:py-2">
        {t('skip')}
      </a>
      <div className="page flex h-[72px] items-center gap-8">
        <Link to={to('home')} aria-label={t('nav.home')}>
          <BrandMark />
        </Link>
        <nav aria-label={t('nav.label')} className="hidden items-center gap-6 text-md lg:flex">
          {links}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <LanguageLink className="hidden sm:flex" />
          <ThemeButton />
          <a href={WEB_APP_URL} className="hidden h-11 items-center rounded-md px-3 text-md font-medium text-text-muted hover:text-text lg:flex">
            {t('nav.login')}
          </a>
          <ButtonLink to={to('contact')} className="ml-2 hidden !min-h-11 sm:inline-flex">
            {t('cta.demo')}
          </ButtonLink>
          <button
            type="button"
            className="flex h-11 w-11 items-center justify-center rounded-md text-text hover:bg-surface-muted lg:hidden"
            aria-label={t('nav.menu')}
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="h-6 w-6" aria-hidden="true" /> : <Menu className="h-6 w-6" aria-hidden="true" />}
          </button>
        </div>
      </div>
      {open ? (
        <nav id="mobile-nav" aria-label={t('nav.label')} className="page flex flex-col border-t border-border bg-surface pb-6 pt-2 text-lg lg:hidden">
          {links}
          <a href={WEB_APP_URL} className="flex min-h-12 items-center font-medium text-text-muted">
            {t('nav.login')}
          </a>
          <LanguageLink className="-ml-3 text-lg sm:hidden" />
          <ButtonLink to={to('contact')} className="mt-3 sm:hidden">
            {t('cta.demo')}
          </ButtonLink>
        </nav>
      ) : null}
    </header>
  );
}
