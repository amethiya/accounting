import { BarChart3, Layers, ShieldCheck } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import type { ReactNode } from 'react';

import { useBrandMeta, useTheme } from '../../shared/hooks/useTheme.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { logoOnInkClass } from '../../shared/lib/brand-logo.js';
import { supportLinks } from '../../shared/lib/brandSupport.js';
import { PoweredBy, cn } from '../../shared/ui/index.js';

// The language picker pulls in the Radix select (~30 kB); it is a footer control, so it loads after the card (T-4219 AC1).
const LanguageSelect = lazy(() =>
  import('../../features/switch-language/LanguageSelect.js').then((m) => ({ default: m.LanguageSelect })),
);

const VALUE_LINES = [
  { key: 'panel.value1', icon: Layers },
  { key: 'panel.value2', icon: BarChart3 },
  { key: 'panel.value3', icon: ShieldCheck },
] as const;

export interface AuthLayoutProps {
  children: ReactNode;
  /** Shown above the card below `lg` (the brand panel is hidden there). Login passes its headline. */
  compactHeading?: ReactNode;
  /** Extra line under the language picker. */
  footer?: ReactNode;
}

/**
 * The split layout shared by sign-in and accept-invite (T-4006 D4, same as the admin portal's T-4005 D5).
 * From `lg`: a brand panel on the ink `sidebar` surface (logo, product name, tagline, three value lines)
 * beside a centred form card. Below `lg` only the card shows, with the logo above it. Brand name, logo
 * and copy come from the resolved brand (`useTheme()`, the `brand` namespace); nothing is hard-coded.
 */
export function AuthLayout({ children, compactHeading, footer }: AuthLayoutProps) {
  const brand = useTheme();
  const { support } = useBrandMeta();
  const links = supportLinks(support);
  const { t } = useAppTranslation(['auth', 'brand']);
  const [logoFailed, setLogoFailed] = useState(false);

  const logo = logoFailed ? null : (
    <img
      src={brand.logo}
      alt={t('auth:logoAlt')}
      className={cn('h-10 w-10 shrink-0', logoOnInkClass(brand.logo))}
      onError={() => setLogoFailed(true)}
    />
  );

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-1/2 max-w-[640px] shrink-0 flex-col justify-between bg-sidebar p-12 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-3">
          {logo}
          <span className="text-lg font-semibold">{brand.name}</span>
        </div>
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-3">
            <h2 className="text-3xl font-semibold tracking-tight">{t('brand:tagline')}</h2>
            <p className="text-base text-sidebar-muted">{t('auth:panel.subtitle')}</p>
          </div>
          <ul className="flex flex-col gap-4">
            {VALUE_LINES.map(({ key, icon: Icon }) => (
              <li key={key} className="flex items-center gap-3 text-base">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-sidebar-hover text-sidebar-foreground">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <span>{t(`auth:${key}`)}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-sidebar-muted">{t('brand:footerText')}</p>
      </aside>

      <main className="flex min-w-0 flex-1 items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-sm animate-in fade-in duration-slow ease-enter">
          <div className="mb-6 flex flex-col items-center gap-2 text-center lg:hidden">
            {logo}
            {compactHeading ?? <span className="text-lg font-semibold text-text">{brand.name}</span>}
            <p className="text-sm text-text-muted">{t('brand:tagline')}</p>
          </div>
          {children}
          <div className="mt-4 flex flex-col items-center gap-3 text-center text-xs text-text-muted">
            <Suspense fallback={null}>
              <LanguageSelect />
            </Suspense>
            {links.length > 0 ? (
              <p data-testid="auth-support">
                {t('brand:needHelp')}{' '}
                {links.map((link, index) => (
                  <span key={link.kind}>
                    {index > 0 ? ' · ' : null}
                    <a href={link.href} className="font-medium text-primary underline-offset-2 hover:underline" {...link.attrs}>
                      {link.label}
                    </a>
                  </span>
                ))}
              </p>
            ) : null}
            {footer}
            <PoweredBy />
            <p className="lg:hidden">{t('brand:footerText')}</p>
          </div>
        </div>
      </main>
    </div>
  );
}
