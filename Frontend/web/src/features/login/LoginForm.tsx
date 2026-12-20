import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useNavigate } from 'react-router-dom';
import type { Location } from 'react-router-dom';
import { z } from 'zod';

import { MfaCodeField } from './MfaCodeField.js';
import { login } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Badge, Button, Input, Label } from '../../shared/ui/index.js';

interface LoginLocationState {
  from?: Location;
}

/** Validation messages are translation keys, translated where they are shown, so an error
 * already on screen follows a language switch. */
type ValidationKey = 'validation.emailRequired' | 'validation.emailInvalid' | 'validation.passwordRequired';

const formSchema = z.object({
  email: z
    .string()
    .min(1, 'validation.emailRequired' satisfies ValidationKey)
    .email('validation.emailInvalid' satisfies ValidationKey),
  password: z.string().min(1, 'validation.passwordRequired' satisfies ValidationKey),
  mfaCode: z.string().optional(),
});
type FormValues = z.infer<typeof formSchema>;

/** UI-demo only — no backend account exists yet behind these credentials. */
const SAMPLE_CREDENTIALS: FormValues = {
  email: 'demo@booksERP.dev',
  password: 'Demo@1234',
  mfaCode: '',
};

/**
 * Single-call login (T-0204 / auth.schema.ts): `mfaCode` rides on the same
 * request as the credentials. When the account has MFA enabled and no code
 * was sent yet, the API returns `{ mfaRequired: true }` with no tokens — the
 * form then reveals the code field and resubmits the *same* credentials.
 */
export function LoginForm() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useAppTranslation('auth');
  const [needsMfaCode, setNeedsMfaCode] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: '', password: '', mfaCode: '' },
  });

  const loginMutation = useMutation({
    mutationFn: (values: FormValues) =>
      login({
        email: values.email,
        password: values.password,
        ...(values.mfaCode ? { mfaCode: values.mfaCode } : {}),
      }),
    onSuccess: (result) => {
      if ('mfaRequired' in result) {
        setNeedsMfaCode(true);
        return;
      }
      useSessionStore.getState().signIn(result);
      const from = (location.state as LoginLocationState | null)?.from;
      const destination = from ? `${from.pathname}${from.search}` : '/';
      navigate(destination, { replace: true });
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={form.handleSubmit((values) => loginMutation.mutate(values))}
      noValidate
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">{t('fields.email')}</Label>
        <Input
          id="email"
          type="email"
          autoComplete="username"
          placeholder={t('fields.emailPlaceholder')}
          disabled={needsMfaCode}
          {...form.register('email')}
        />
        {form.formState.errors.email && (
          <p className="text-sm text-danger">{t(form.formState.errors.email.message as ValidationKey)}</p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">{t('fields.password')}</Label>
          <a href="#forgot-password" className="text-xs text-text-muted hover:text-primary hover:underline">
            {t('fields.forgot')}
          </a>
        </div>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder={t('fields.passwordPlaceholder')}
          disabled={needsMfaCode}
          {...form.register('password')}
        />
        {form.formState.errors.password && (
          <p className="text-sm text-danger">{t(form.formState.errors.password.message as ValidationKey)}</p>
        )}
      </div>

      {needsMfaCode && <MfaCodeField autoFocus {...form.register('mfaCode')} />}

      {loginMutation.isError && <Badge variant="danger">{translateApiError(loginMutation.error)}</Badge>}

      <Button type="submit" disabled={loginMutation.isPending}>
        {loginMutation.isPending
          ? t('signIn.submitting')
          : needsMfaCode
            ? t('signIn.verify')
            : t('signIn.submit')}
      </Button>

      {!needsMfaCode && (
        <button
          type="button"
          className="text-center text-xs text-text-muted underline-offset-2 hover:text-primary hover:underline"
          onClick={() => form.reset(SAMPLE_CREDENTIALS)}
        >
          {t('sample', { email: SAMPLE_CREDENTIALS.email })}
        </button>
      )}
    </form>
  );
}
