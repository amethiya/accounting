import { BarChart3, ShieldCheck, Layers } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { CredentialsForm, ScopeChooser, useLoginFlow } from '../../features/login/index.js';
import { LanguageSelect } from '../../features/switch-language/index.js';
import { useBrandMeta, useTheme } from '../../shared/hooks/useTheme.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { logoOnInkClass } from '../../shared/lib/brand-logo.js';
import { supportLinks } from '../../shared/lib/brandSupport.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import type { SignOutReasonKey } from '../../shared/model/session.store.js';
import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle, PoweredBy, cn } from '../../shared/ui/index.js';

interface LoginLocationState {
  reason?: SignOutReasonKey | null;
}

const VALUE_LINES = [
  { key: 'panel.value1', icon: Layers },
  { key: 'panel.value2', icon: BarChart3 },
  { key: 'panel.value3', icon: ShieldCheck },
] as const;

/**
 * `/login`, public, outside the app shell (T-4005 D5). From `lg` the screen splits: a brand panel on the
 * ink `sidebar` surface (logo, product name, tagline, three value lines) and a centred sign-in card.
 * Below `lg` only the card shows, with the logo above it. Behaviour is unchanged: single-call login,
 * `mfaCode` on the same request once the API reports `{ mfaRequired: true }`, and redirect to `/` when
 * already authenticated. Brand name and logo come from the resolved brand.
 */
export function LoginPage() {
  const brand = useTheme();
  const flow = useLoginFlow();
  const links = supportLinks(useBrandMeta().support);
  const { t } = useAppTranslation(['auth', 'brand']);
  const status = useSessionStore((state) => state.status);
  const location = useLocation();
  const storeReason = useSessionStore((state) => state.signOutReason);
  const reason = (location.state as LoginLocationState | null)?.reason ?? storeReason;
  const [logoFailed, setLogoFailed] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
  }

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
            <h1 className="text-xl font-semibold text-text">{t('brand:loginHeadline')}</h1>
            <p className="text-sm text-text-muted">{t('brand:tagline')}</p>
          </div>

          {reason && (
            <Alert tone="info" className="mb-4" title={t(`auth:signOutReason.${reason}`)} />
          )}

          <Card>
            <CardHeader>
              <CardTitle>{flow.scopes ? t('auth:chooseScope.title') : flow.needsMfaCode ? t('auth:signIn.mfaTitle') : t('auth:signIn.title')}</CardTitle>
              <CardDescription>
                {flow.scopes ? t('auth:chooseScope.description') : flow.needsMfaCode ? t('auth:signIn.mfaDescription') : t('brand:loginSubheadline')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {flow.scopes ? (
                <ScopeChooser scopes={flow.scopes} onChoose={flow.choose} busy={flow.isChoosing} error={flow.chooseError} />
              ) : (
                <div className="flex flex-col gap-4">
                  {flow.noAccess ? <Alert tone="warning" title={t('auth:noAccess.title')} description={t('auth:noAccess.description')} /> : null}
                  <CredentialsForm
                    needsMfaCode={flow.needsMfaCode}
                    onSubmit={flow.submit}
                    isSubmitting={flow.isSubmitting}
                    error={flow.error}
                  />
                </div>
              )}
            </CardContent>
          </Card>

          <div className="mt-4 flex flex-col items-center gap-3 text-center text-xs text-text-muted">
            <LanguageSelect />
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
            ) : (
              <p>{t('brand:supportLine')}</p>
            )}
            <PoweredBy />
            <p className="lg:hidden">{t('brand:footerText')}</p>
          </div>
        </div>
      </main>
    </div>
  );
}
