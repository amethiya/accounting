import type { LookupInvitationResponse } from '@books/shared';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { AcceptInvitationForm, RateLimitedNotice, rateLimitSeconds } from '../../features/accept-invitation/index.js';
import type { AuthSuccess } from '../../shared/api/auth.js';
import { ApiError } from '../../shared/api/client.js';
import { lookupInvitation } from '../../shared/api/users.js';
import { COMPANY_HOME, PRACTICE_HOME } from '../../shared/hooks/useActingContext.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from '../../shared/ui/index.js';
import { AuthLayout } from '../../widgets/auth-layout/index.js';

/** Reads `#token=…` from the address bar. The link carries the token in the fragment so no server, log or Referer ever sees it. */
function readToken(): string | null {
  const hash = window.location.hash.replace(/^#/, '');
  const token = new URLSearchParams(hash).get('token');
  return token && token.length > 0 ? token : null;
}

/** Where the admin portal lives; without it the page only names the portal. */
const ADMIN_URL = import.meta.env.VITE_ADMIN_URL || null;

type State =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'invalid'; error: ApiError | null }
  | { kind: 'limited'; seconds: number }
  | { kind: 'error'; error: unknown }
  | { kind: 'ready'; invitation: LookupInvitationResponse }
  | { kind: 'joinedAdmin'; scope: 'partner' | 'platform'; name: string; login: AuthSuccess };

/**
 * `/accept-invite` (T-0705 D5): public, on the login page's layout. The token is read once, removed
 * from the address bar at once with `history.replaceState`, kept in memory only, and posted in a
 * body. On success the session store's own `signIn` is used and the acting context is the invited
 * company or firm.
 */
export function AcceptInvitePage() {
  const { t } = useAppTranslation(['auth', 'brand', 'errors']);
  const navigate = useNavigate();
  // `useState` keeps the token across StrictMode's second render, after the fragment is gone.
  const [token, setToken] = useState<string | null>(readToken);
  const [state, setState] = useState<State>(token ? { kind: 'loading' } : { kind: 'missing' });
  const [attempt, setAttempt] = useState(0);
  const looked = useRef<number | null>(null);
  const signedInAs = useSessionStore((s) => (s.status === 'authenticated' ? s.user?.email ?? null : null));
  const [confirmedSwitch, setConfirmedSwitch] = useState(false);

  useEffect(() => {
    function strip() {
      if (window.location.hash) {
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
      }
    }
    // Gone from the address bar, history and any screenshot, before anything else happens.
    strip();
    // A second link pasted into the same tab only changes the fragment: take it, then remove it again.
    function onHashChange() {
      const next = readToken();
      strip();
      if (next) {
        setToken(next);
        setConfirmedSwitch(false);
        setAttempt((n) => n + 1);
      }
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!token || looked.current === attempt) return;
    looked.current = attempt;
    const controller = new AbortController();
    setState({ kind: 'loading' });
    lookupInvitation(token, controller.signal)
      .then((invitation) => setState({ kind: 'ready', invitation }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError) {
          const seconds = rateLimitSeconds(error);
          if (seconds !== null) return setState({ kind: 'limited', seconds });
          if (error.reason === 'USERS_INVITATION_INVALID' || error.status === 404) return setState({ kind: 'invalid', error });
        }
        setState({ kind: 'error', error });
      });
    // No abort on cleanup: StrictMode's throwaway first mount must not cancel the one real lookup.
  }, [token, attempt]);

  function onAccepted(result: AuthSuccess) {
    const scopeType = state.kind === 'ready' ? state.invitation.scopeType : null;
    if (state.kind === 'ready' && (scopeType === 'partner' || scopeType === 'platform')) {
      // M44, M45: partners and the platform are run from the admin portal, so say where to go instead of dropping them into the books app.
      setState({ kind: 'joinedAdmin', scope: scopeType, name: state.invitation.scopeName, login: result });
      return;
    }
    openApp(result);
  }

  function openApp(result: AuthSuccess) {
    const store = useSessionStore.getState();
    // A different user was signed in: end that session first so no cached data of theirs survives.
    if (store.status === 'authenticated') store.signOut();
    useSessionStore.getState().signIn(result);
    const scope = result.defaultScope;
    if (scope?.scopeType === 'company' && scope.scopeId) {
      useSessionStore.getState().setActingContext({ kind: 'company', companyId: scope.scopeId });
      void navigate(COMPANY_HOME, { replace: true });
    } else if (scope?.scopeType === 'ca_firm' && scope.scopeId) {
      useSessionStore.getState().setActingContext({ kind: 'scope', scopeType: 'ca_firm', scopeId: scope.scopeId });
      void navigate(PRACTICE_HOME, { replace: true });
    } else {
      void navigate('/', { replace: true });
    }
  }

  const invitation = state.kind === 'ready' ? state.invitation : null;
  const mustConfirmSwitch = invitation !== null && signedInAs !== null && !confirmedSwitch;

  return (
    <AuthLayout>
        <Card>
          <CardHeader>
            <CardTitle>{t('auth:invite.title')}</CardTitle>
            {invitation ? (
              <CardDescription>
                {t('auth:invite.summary', {
                  inviter: invitation.inviterName,
                  scope: invitation.scopeName,
                  context: invitation.scopeType,
                })}
              </CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {state.kind === 'loading' ? (
              <div className="flex flex-col gap-2" aria-busy="true">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : null}

            {state.kind === 'missing' || state.kind === 'invalid' ? (
              <Alert tone="danger" title={t('auth:invite.invalid.title')} description={t('auth:invite.invalid.body')} />
            ) : null}

            {state.kind === 'limited' ? (
              <div className="flex flex-col gap-3">
                <RateLimitedNotice seconds={state.seconds} />
                <Button type="button" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                  {t('auth:invite.retry')}
                </Button>
              </div>
            ) : null}

            {state.kind === 'error' ? (
              <div className="flex flex-col gap-3">
                <Alert tone="danger" title={translateApiError(state.error)} />
                <Button type="button" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                  {t('auth:invite.retry')}
                </Button>
              </div>
            ) : null}

            {state.kind === 'joinedAdmin' ? (
              <div className="flex flex-col gap-4">
                <Alert tone="success" title={t('auth:invite.partner.joined', { partner: state.name })} description={state.scope === 'platform' ? t('auth:invite.partner.nextStaff') : t('auth:invite.partner.next')} />
                <div className="flex flex-wrap gap-2">
                  {ADMIN_URL ? (
                    <Button asChild>
                      <a href={ADMIN_URL}>{t('auth:invite.partner.openAdmin')}</a>
                    </Button>
                  ) : null}
                  {state.login.defaultScope?.scopeType === 'ca_firm' ? (
                    <Button type="button" variant="secondary" onClick={() => openApp(state.login)}>
                      {t('auth:invite.partner.openFirm')}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {invitation ? (
              <>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-text-muted">{t('auth:invite.detail.email')}</dt>
                  <dd className="break-all text-text">{invitation.email}</dd>
                  <dt className="text-text-muted">{t('auth:invite.detail.roles')}</dt>
                  <dd className="text-text">{invitation.roles.map((role) => role.name).join(', ')}</dd>
                  <dt className="text-text-muted">{t('auth:invite.detail.expires')}</dt>
                  <dd className="tabular-nums text-text">{formatDate(invitation.expiresAt)}</dd>
                </dl>

                {mustConfirmSwitch ? (
                  <div className="flex flex-col gap-3">
                    <Alert tone="warning" title={t('auth:invite.switch.title', { email: signedInAs, inviteEmail: invitation.email })} />
                    <div className="flex gap-2">
                      <Button type="button" onClick={() => setConfirmedSwitch(true)}>
                        {t('auth:invite.switch.continue')}
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => void navigate('/', { replace: true })}>
                        {t('auth:invite.switch.cancel')}
                      </Button>
                    </div>
                  </div>
                ) : token ? (
                  <AcceptInvitationForm token={token} invitation={invitation} onAccepted={onAccepted} />
                ) : null}
              </>
            ) : null}
          </CardContent>
        </Card>

    </AuthLayout>
  );
}
