import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { refreshSession } from '../../shared/api/session-refresh.js';
import { startSessionEvents } from '../../shared/api/sessionEvents.js';
import { storedActingContext } from '../../shared/api/tokens.js';
import { getMyProfile } from '../../shared/api/users.js';
import { isEnabledLocale, setLocale, useAppTranslation } from '../../shared/i18n/index.js';
import { syncActingContext } from '../../shared/model/acting-context.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Button, Spinner } from '../../shared/ui/index.js';

export interface AuthProviderProps {
  children: ReactNode;
}

/** Auto-retry delays while the API is unreachable (T-0605 D7); the last one repeats. */
const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000];

/**
 * Bootstraps the session on load (T-0208, T-0605). Rehydrates the persisted refresh
 * token + advisory snapshot, exchanges it through `refreshSession()` (the single refresh
 * path, serialised across tabs), and only then flips `status` off `bootstrapping`.
 *
 * Only a definitive 401 ends the session, with a reason code for the login page. A network
 * error, 429 or 5xx keeps the stored session and shows a "can't reach the server" screen that
 * retries by itself (1 s, 2 s, 4 s, 8 s, then every 8 s; `Retry-After` wins when readable).
 * The strings come from the preloaded `errors` namespace: this component sits above the
 * router's Suspense boundary, so it cannot wait for a lazily loaded one.
 *
 * A `useRef` guard prevents React 18 StrictMode's double effect from making two refresh calls.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const { t } = useAppTranslation('errors');
  const status = useSessionStore((state) => state.status);
  const hasBootstrapped = useRef(false);
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [unreachable, setUnreachable] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const bootstrap = useCallback(async () => {
    clearTimeout(timer.current);
    setRetrying(true);
    const outcome = await refreshSession();
    setRetrying(false);
    const session = useSessionStore.getState();
    switch (outcome.kind) {
      case 'ok':
        failures.current = 0;
        setUnreachable(false);
        // `/auth/refresh` returns tokens only (T-0208 decision #2); the rest of the session
        // comes back from the stored snapshot, shaped like a fresh login's response.
        session.signIn({
          accessToken: outcome.tokens.accessToken,
          accessTokenExpiresInSeconds: outcome.tokens.accessTokenExpiresInSeconds,
          refreshToken: outcome.tokens.refreshToken,
          refreshTokenExpiresInSeconds: outcome.tokens.refreshTokenExpiresInSeconds,
          user: outcome.snapshot.user,
          defaultScope: outcome.snapshot.defaultScope,
          permissions: outcome.snapshot.permissions,
        });
        // The stored context (migrating an old `activeCompanyId`-only snapshot). The effect
        // below then replaces the advisory permissions with the server's answer for it.
        session.setActingContext(storedActingContext(outcome.snapshot));
        return;
      case 'ended':
        setUnreachable(false);
        session.signOut(outcome.reason);
        return;
      case 'none':
        // Nothing stored, or another tab's different user: end this tab only, never touch storage.
        setUnreachable(false);
        session.endLocalSession();
        return;
      case 'transient': {
        const delay =
          outcome.retryAfterMs ?? RETRY_DELAYS_MS[Math.min(failures.current, RETRY_DELAYS_MS.length - 1)] ?? 8000;
        failures.current += 1;
        setUnreachable(true);
        timer.current = setTimeout(() => void bootstrap(), delay);
        return;
      }
    }
  }, []);

  useEffect(() => {
    if (hasBootstrapped.current) {
      return;
    }
    hasBootstrapped.current = true;
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Every sign-in (login form or page-load bootstrap) starts a new epoch: fetch the server's
  // permission set for the stored context (T-0603 D2). A context switch does not bump the epoch;
  // it runs its own sync.
  const sessionEpoch = useSessionStore((state) => state.sessionEpoch);
  const syncedEpoch = useRef<number | null>(null);
  useEffect(() => {
    if (status !== 'authenticated' || syncedEpoch.current === sessionEpoch) {
      return;
    }
    syncedEpoch.current = sessionEpoch;
    void syncActingContext();
    // T-0705 D6: the language saved on the profile wins over this browser's local choice.
    void getMyProfile()
      .then((profile) => {
        if (useSessionStore.getState().sessionEpoch === sessionEpoch && profile.locale && isEnabledLocale(profile.locale)) {
          void setLocale(profile.locale);
        }
      })
      .catch(() => undefined);
  }, [status, sessionEpoch]);

  // Push logout (T-0705 D7): one stream per signed-in epoch, closed on sign-out.
  useEffect(() => {
    if (status !== 'authenticated') return;
    return startSessionEvents();
  }, [status, sessionEpoch]);

  if (status === 'bootstrapping') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-muted p-4">
        {unreachable ? (
          <div role="alert" className="flex max-w-sm flex-col items-center gap-3 text-center">
            <h1 className="text-lg font-semibold text-text">{t('client.unreachableTitle')}</h1>
            <p className="text-sm text-text-muted">{t('client.unreachableBody')}</p>
            <Button onClick={() => void bootstrap()} disabled={retrying}>
              {retrying ? t('client.retrying') : t('client.retryNow')}
            </Button>
          </div>
        ) : (
          <Spinner />
        )}
      </div>
    );
  }

  return <>{children}</>;
}
