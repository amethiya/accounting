import { Navigate, useLocation } from 'react-router-dom';

import { LoginForm } from '../../features/login/LoginForm.js';
import { useBrandMeta } from '../../shared/hooks/useTheme.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { supportLinks } from '../../shared/lib/brandSupport.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import type { SignOutReasonKey } from '../../shared/model/session.store.js';
import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../shared/ui/index.js';
import { AuthLayout } from '../../widgets/auth-layout/index.js';

interface LoginLocationState {
  reason?: SignOutReasonKey | null;
}

/**
 * Public login route (`/login`), outside the authenticated app shell.
 * Redirects to `/` when already authenticated (T-0208 AC), so a signed-in
 * user who navigates here directly bounces straight back rather than seeing
 * the form. `AuthProvider` already keeps this from flashing during bootstrap
 * by blocking the whole router until the session is resolved.
 *
 * The headline, tagline, support line and footer come from the `brand`
 * namespace, so a partner's brand file can override them (T-0501 section E).
 */
export function LoginPage() {
  const { t } = useAppTranslation(['auth', 'brand']);
  const hasBrandSupport = supportLinks(useBrandMeta().support).length > 0;
  const status = useSessionStore((state) => state.status);
  const location = useLocation();
  const storeReason = useSessionStore((state) => state.signOutReason);
  const reason = (location.state as LoginLocationState | null)?.reason ?? storeReason;

  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
  }

  return (
    <AuthLayout
      compactHeading={<h1 className="text-xl font-semibold text-text">{t('brand:loginHeadline')}</h1>}
      // A brand's own support contact (shown by AuthLayout) replaces the generic line (T-2311 D7).
      footer={hasBrandSupport ? null : <p>{t('brand:supportLine')}</p>}
    >
      {reason && (
        <Alert tone="info" className="mb-4" title={t(`auth:signOutReason.${reason}`)} />
      )}
      <Card>
        <CardHeader>
          <CardTitle>{t('auth:signIn.title')}</CardTitle>
          <CardDescription>{t('brand:loginSubheadline')}</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
