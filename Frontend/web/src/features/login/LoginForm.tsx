import { loginId, passwordPolicy } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { Location } from 'react-router-dom';
import { z } from 'zod';

import { MfaCodeField } from './MfaCodeField.js';
import { ApiError, login } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Alert, Badge, Button, Input, Label } from '../../shared/ui/index.js';

interface LoginLocationState {
  from?: Location;
}

/** Validation messages are translation keys, translated where they are shown, so an error
 * already on screen follows a language switch. */
type ValidationKey = 'validation.loginIdRequired' | 'validation.loginIdInvalid' | 'validation.passwordRequired' | 'validation.newPasswordShort' | 'validation.newPasswordDifferent';

const formSchema = z.object({
  /** An email, or the mobile number an accountant made a customer's login with. */
  email: z
    .string()
    .trim()
    .min(1, 'validation.loginIdRequired' satisfies ValidationKey)
    .refine((value) => value === '' || loginId.safeParse(value).success, 'validation.loginIdInvalid' satisfies ValidationKey),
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

const showSample = import.meta.env.DEV && import.meta.env.MODE !== 'production';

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
  // Someone given a starting password by their accountant chooses their own before they get in.
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState({ first: '', again: '' });
  const [chosenError, setChosenError] = useState<ValidationKey | null>(null);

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
        ...(choosing ? { newPassword: chosen.first } : {}),
      }),
    onError: (error) => {
      if (error instanceof ApiError && error.reason === 'AUTH_PASSWORD_CHANGE_REQUIRED') setChoosing(true);
    },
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

  const locked = needsMfaCode || choosing;
  // Being asked for a password of their own is the next step, not a mistake.
  const problem = loginMutation.error instanceof ApiError && loginMutation.error.reason === 'AUTH_PASSWORD_CHANGE_REQUIRED' ? null : loginMutation.error;

  function submit(values: FormValues) {
    if (choosing) {
      const wrong: ValidationKey | null = !passwordPolicy.safeParse(chosen.first).success ? 'validation.newPasswordShort' : chosen.first !== chosen.again ? 'validation.newPasswordDifferent' : null;
      setChosenError(wrong);
      if (wrong) return;
    }
    loginMutation.mutate(values);
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(submit)} noValidate>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">{t('fields.loginId')}</Label>
        <Input
          id="email"
          type="text"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={t('fields.loginIdPlaceholder')}
          readOnly={locked}
          {...form.register('email')}
        />
        {form.formState.errors.email && (
          <p className="text-sm text-danger">{t(form.formState.errors.email.message as ValidationKey)}</p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">{t('fields.password')}</Label>
          <Link to="/forgot-password" className="text-xs text-text-muted hover:text-primary hover:underline">
            {t('fields.forgot')}
          </Link>
        </div>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder={t('fields.passwordPlaceholder')}
          readOnly={locked}
          {...form.register('password')}
        />
        {form.formState.errors.password && (
          <p className="text-sm text-danger">{t(form.formState.errors.password.message as ValidationKey)}</p>
        )}
      </div>

      {needsMfaCode && <MfaCodeField autoFocus {...form.register('mfaCode')} />}

      {choosing && (
        <fieldset className="flex flex-col gap-4 border-t border-border pt-4">
          <Alert tone="info" title={t('choose.title')} description={t('choose.body')} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-password">{t('choose.first')}</Label>
            <Input id="new-password" type="password" autoComplete="new-password" autoFocus value={chosen.first} aria-describedby="new-password-hint" onChange={(e) => setChosen((c) => ({ ...c, first: e.target.value }))} />
            <p id="new-password-hint" className="text-xs text-text-muted">
              {t('invite.field.passwordHint')}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-password-again">{t('choose.again')}</Label>
            <Input id="new-password-again" type="password" autoComplete="new-password" value={chosen.again} onChange={(e) => setChosen((c) => ({ ...c, again: e.target.value }))} />
          </div>
          {chosenError && <p className="text-sm text-danger">{t(chosenError, { min: 10 })}</p>}
        </fieldset>
      )}

      {problem && <Badge variant="danger">{translateApiError(problem)}</Badge>}

      <Button type="submit" disabled={loginMutation.isPending}>
        {loginMutation.isPending
          ? t('signIn.submitting')
          : choosing
            ? t('choose.submit')
            : needsMfaCode
            ? t('signIn.verify')
            : t('signIn.submit')}
      </Button>

      {showSample && !locked && (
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
