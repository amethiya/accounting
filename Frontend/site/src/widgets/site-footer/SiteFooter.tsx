import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { PageId } from '../../shared/config/routes.js';
import { useLocale } from '../../shared/lib/useLocale.js';
import { BrandMark } from '../../shared/ui/BrandMark.js';

export function SiteFooter() {
  const { t } = useTranslation('common');
  const { to } = useLocale();
  const groups: { title: string; links: { page: PageId; label: string }[] }[] = [
    {
      title: t('footer.product'),
      links: [
        { page: 'features', label: t('nav.features') },
        { page: 'how', label: t('nav.how') },
        { page: 'accountants', label: t('nav.accountants') },
        { page: 'pricing', label: t('nav.pricing') },
      ],
    },
    {
      title: t('footer.company'),
      links: [
        { page: 'about', label: t('footer.about') },
        { page: 'contact', label: t('footer.contact') },
        { page: 'privacy', label: t('footer.privacy') },
        { page: 'terms', label: t('footer.terms') },
      ],
    },
  ];
  return (
    <footer className="border-t border-border bg-surface">
      <div className="page grid grid-cols-2 gap-10 py-12 md:grid-cols-[2fr_1fr_1fr] md:py-16">
        <div className="col-span-2 md:col-span-1">
          <BrandMark />
          <p className="mt-4 max-w-[36ch] text-md text-text-muted">{t('footer.line')}</p>
          <p className="mt-6 max-w-[44ch] text-sm text-text-subtle">{t('footer.screens')}</p>
        </div>
        {groups.map((group) => (
          <nav key={group.title} aria-label={group.title}>
            <p className="text-md font-semibold text-text">{group.title}</p>
            <ul className="mt-2">
              {group.links.map((link) => (
                <li key={link.page}>
                  <Link to={to(link.page)} className="inline-flex min-h-10 items-center text-md text-text-muted hover:text-text hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
    </footer>
  );
}
