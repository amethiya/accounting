import { mobileOf } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { z } from 'zod';

import { RateLimitedNotice, rateLimitSeconds } from '../../features/accept-invitation/index.js';
import { forgotPassword } from '../../shared/api/auth.js';
import { ApiError } from '../../shared/api/client.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, FormField, Input } from '../../shared/ui/index.js';
import { AuthLayout } from '../../widgets/auth-layout/index.js';

const emailShape = z.string().trim().email();

/** `/forgot-password`, public: asks for the email and says the same thing whether or not it has an account. */
export function ForgotPasswordPage() {
  const { t } = useAppTranslation('auth');
  const [email, setEmail] = useState('');
  const [wrong, setWrong] = useState(false);
  const send = useMutation({ mutationFn: () => forgotPassword(email.trim()) });
  const seconds = send.error instanceof ApiError ? rateLimitSeconds(send.error) : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const valid = emailShape.safeParse(email).success;
    setWrong(!valid);
    if (valid) send.mutate();
  }

  return (
    <AuthLayout>
      <Card>
        <CardHeader>
          <CardTitle>{send.isSuccess ? t('reset.sentTitle') : t('reset.askTitle')}</CardTitle>
          <CardDescription>{send.isSuccess ? t('reset.sentBody', { email: email.trim() }) : t('reset.askBody')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {send.isSuccess ? null : (
            <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
              {seconds !== null ? <RateLimitedNotice seconds={seconds} /> : send.error ? <Alert tone="danger" title={translateApiError(send.error)} /> : null}
              <FormField label={t('fields.email')} hint={t('reset.mobile')} {...(wrong ? { error: mobileOf(email) ? t('reset.mobile') : t('validation.emailInvalid') } : {})}>
                <Input type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
              </FormField>
              <Button type="submit" loading={send.isPending}>
                {t('reset.send')}
              </Button>
            </form>
          )}
          <Link to="/login" className="text-center text-sm text-text-muted underline-offset-2 hover:text-primary hover:underline">
            {t('reset.back')}
          </Link>
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
