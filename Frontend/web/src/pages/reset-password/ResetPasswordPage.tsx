import { passwordPolicy } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';

import { RateLimitedNotice, rateLimitSeconds } from '../../features/accept-invitation/index.js';
import { resetPassword } from '../../shared/api/auth.js';
import { ApiError } from '../../shared/api/client.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, FormField, Input } from '../../shared/ui/index.js';
import { AuthLayout } from '../../widgets/auth-layout/index.js';

const MIN_LENGTH = 10;
const readToken = (): string | null => new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token') || null;

/**
 * `/reset-password`, public, opened from the email. As on the invitation page the token comes in the fragment, leaves the
 * address bar at once and is sent only in a body.
 */
export function ResetPasswordPage() {
  const { t } = useAppTranslation('auth');
  const [token, setToken] = useState(readToken);
  const [first, setFirst] = useState('');
  const [again, setAgain] = useState('');
  const [errors, setErrors] = useState<{ first?: string; again?: string }>({});
  const save = useMutation({
    mutationFn: (link: string) => resetPassword({ token: link, newPassword: first }),
    // Every session of the account has ended, so one open in this browser is over too.
    onSuccess: () => useSessionStore.getState().signOut('passwordChanged'),
  });

  useEffect(() => {
    const strip = () => {
      if (window.location.hash) window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
    };
    strip();
    // A newer link opened in the same tab only changes the fragment.
    const onHashChange = () => {
      const next = readToken();
      strip();
      if (next) setToken(next);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  function submit(event: FormEvent, link: string) {
    event.preventDefault();
    const found = {
      ...(passwordPolicy.safeParse(first).success ? {} : { first: t('changePassword.short', { min: MIN_LENGTH }) }),
      ...(first === again ? {} : { again: t('changePassword.different') }),
    };
    setErrors(found);
    if (Object.keys(found).length === 0) save.mutate(link);
  }

  const failure = save.error instanceof ApiError ? save.error : null;
  const seconds = failure ? rateLimitSeconds(failure) : null;
  const unusable = token === null || failure?.reason === 'AUTH_RESET_LINK_INVALID';
  const title = save.isSuccess ? t('reset.doneTitle') : unusable ? t('reset.invalidTitle') : t('reset.title');

  return (
    <AuthLayout>
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          {save.isSuccess || unusable ? <CardDescription>{save.isSuccess ? t('reset.doneBody') : t('reset.invalidBody')}</CardDescription> : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {save.isSuccess || unusable ? (
            <Button asChild>
              <Link to={save.isSuccess ? '/login' : '/forgot-password'}>{save.isSuccess ? t('reset.signIn') : t('reset.askAgain')}</Link>
            </Button>
          ) : (
            <form className="flex flex-col gap-4" noValidate onSubmit={(event) => submit(event, token)}>
              {seconds !== null ? <RateLimitedNotice seconds={seconds} /> : save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
              <FormField label={t('changePassword.next')} hint={t('changePassword.hint', { min: MIN_LENGTH })} {...(errors.first ? { error: errors.first } : {})}>
                <Input type="password" autoComplete="new-password" autoFocus value={first} onChange={(e) => setFirst(e.target.value)} />
              </FormField>
              <FormField label={t('changePassword.again')} {...(errors.again ? { error: errors.again } : {})}>
                <Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
              </FormField>
              <Button type="submit" loading={save.isPending}>
                {t('reset.submit')}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
