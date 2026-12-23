import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import type { LoginRequest } from '../../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Input, Label } from '../../../shared/ui/index.js';

/** Validation messages are translation keys, translated where they are shown, so an error
 * already on screen follows a language switch. */
type ValidationKey = 'validation.emailInvalid' | 'validation.passwordRequired';

const formSchema = z.object({
  email: z.string().email('validation.emailInvalid' satisfies ValidationKey),
  password: z.string().min(1, 'validation.passwordRequired' satisfies ValidationKey),
  mfaCode: z.string().optional(),
});
type FormValues = z.infer<typeof formSchema>;

/** UI-demo only — no backend account exists yet behind these credentials. */
const SAMPLE_CREDENTIALS: FormValues = {
  email: 'admin-demo@booksERP.dev',
  password: 'Demo@1234',
  mfaCode: '',
};

const showSample = import.meta.env.DEV && import.meta.env.MODE !== 'production';
/** The page where a forgotten password is replaced is in the main app; an account is the same in both. */
const FORGOT_URL = import.meta.env.VITE_WEB_APP_URL ? `${import.meta.env.VITE_WEB_APP_URL.replace(/\/+$/, '')}/forgot-password` : null;

interface CredentialsFormProps {
  needsMfaCode: boolean;
  onSubmit: (values: LoginRequest) => void;
  isSubmitting: boolean;
  error: unknown;
}

/**
 * Single-call login form: `mfaCode` rides on the same request as the
 * credentials (auth.schema.ts). The code field only appears once a first
 * attempt came back `{ mfaRequired: true }`.
 */
export function CredentialsForm({ needsMfaCode, onSubmit, isSubmitting, error }: CredentialsFormProps) {
  const { t } = useAppTranslation('auth');
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema) });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit((values) => onSubmit({ ...values, mfaCode: values.mfaCode || undefined }))}
      noValidate
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">{t('fields.email')}</Label>
        <Input id="email" type="email" autoComplete="username" disabled={needsMfaCode} {...register('email')} />
        {errors.email && <p className="text-sm text-danger">{t(errors.email.message as ValidationKey)}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">{t('fields.password')}</Label>
          {FORGOT_URL ? (
            <a href={FORGOT_URL} className="text-xs text-text-muted hover:text-primary hover:underline">
              {t('fields.forgot')}
            </a>
          ) : null}
        </div>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          disabled={needsMfaCode}
          {...register('password')}
        />
        {errors.password && <p className="text-sm text-danger">{t(errors.password.message as ValidationKey)}</p>}
      </div>
      {needsMfaCode && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mfa-code">{t('fields.mfaLabel')}</Label>
          <p className="text-sm text-text-muted">{t('fields.mfaHelp')}</p>
          <Input
            id="mfa-code"
            autoCapitalize="characters"
            spellCheck={false}
            autoComplete="one-time-code"
            maxLength={24}
            placeholder="000000"
            autoFocus
            {...register('mfaCode')}
          />
        </div>
      )}
      {error !== null && error !== undefined && (
        <Alert tone="danger" title={t('signIn.errorTitle')} description={translateApiError(error)} />
      )}
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? t('signIn.submitting') : needsMfaCode ? t('signIn.verify') : t('signIn.submit')}
      </Button>
      {showSample && !needsMfaCode && (
        <button
          type="button"
          className="text-center text-xs text-text-muted underline-offset-2 hover:text-primary hover:underline"
          onClick={() => reset(SAMPLE_CREDENTIALS)}
        >
          {t('sample', { email: SAMPLE_CREDENTIALS.email })}
        </button>
      )}
    </form>
  );
}
