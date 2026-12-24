import { loginId, passwordPolicy } from '@books/shared';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { Location } from 'react-router-dom';

import { useMfaCodeField } from './useMfaCodeField.js';
import { ApiError, login } from '../../shared/api/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Alert, Button, Form, asTyped } from '../../shared/ui/index.js';

interface LoginLocationState {
  from?: Location;
}

interface LoginValues {
  email: string;
  password: string;
  mfaCode: string;
  newPassword: string;
  newPasswordAgain: string;
}

const BLANK: LoginValues = { email: '', password: '', mfaCode: '', newPassword: '', newPasswordAgain: '' };

/** UI-demo only — no backend account exists yet behind these credentials. */
const SAMPLE_CREDENTIALS: LoginValues = { ...BLANK, email: 'demo@booksERP.dev', password: 'Demo@1234' };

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
  const mfaCodeField = useMfaCodeField();
  const [needsMfaCode, setNeedsMfaCode] = useState(false);
  // Someone given a starting password by their accountant chooses their own before they get in.
  const [choosing, setChoosing] = useState(false);
  const locked = needsMfaCode || choosing;

  async function signIn({ email, password, mfaCode, newPassword }: LoginValues) {
    try {
      const result = await login({ email: email.trim(), password, ...(mfaCode ? { mfaCode } : {}), ...(choosing ? { newPassword } : {}) });
      if ('mfaRequired' in result) {
        setNeedsMfaCode(true);
        return;
      }
      useSessionStore.getState().signIn(result);
      const from = (location.state as LoginLocationState | null)?.from;
      navigate(from ? `${from.pathname}${from.search}` : '/', { replace: true });
    } catch (error) {
      // Being asked for a password of their own is the next step, not a mistake.
      if (error instanceof ApiError && error.reason === 'AUTH_PASSWORD_CHANGE_REQUIRED') setChoosing(true);
      else throw error;
    }
  }

  /** An email, or the mobile number an accountant made a customer's login with. */
  function loginIdRule(value: unknown): string | undefined {
    if (String(value).trim() === '') return t('validation.loginIdRequired');
    return loginId.safeParse(value).success ? undefined : t('validation.loginIdInvalid');
  }

  return (
    <Form
      className="gap-4"
      bodyClassName="gap-4"
      columns={1}
      initialValues={BLANK}
      toBody={asTyped}
      onSubmit={signIn}
      notice={choosing ? <Alert tone="info" title={t('choose.title')} description={t('choose.body')} /> : null}
      fields={[
        {
          name: 'email',
          id: 'email',
          type: 'email',
          label: t('fields.loginId'),
          placeholder: t('fields.loginIdPlaceholder'),
          autoComplete: 'username',
          disabled: locked,
          validation: { custom: loginIdRule },
        },
        {
          name: 'password',
          id: 'password',
          type: 'password',
          label: t('fields.password'),
          placeholder: t('fields.passwordPlaceholder'),
          autoComplete: 'current-password',
          disabled: locked,
          validation: { custom: (value) => (value === '' ? t('validation.passwordRequired') : undefined) },
        },
        { ...mfaCodeField, autoFocus: true, show: () => needsMfaCode },
        {
          name: 'newPassword',
          type: 'password',
          label: t('choose.first'),
          hint: t('invite.field.passwordHint'),
          autoComplete: 'new-password',
          autoFocus: true,
          show: () => choosing,
          validation: { custom: (value) => (passwordPolicy.safeParse(value).success ? undefined : t('validation.newPasswordShort', { min: 10 })) },
        },
        {
          name: 'newPasswordAgain',
          type: 'password',
          label: t('choose.again'),
          autoComplete: 'new-password',
          show: () => choosing,
          validation: { custom: (value, { newPassword }) => (value === newPassword ? undefined : t('validation.newPasswordDifferent')) },
        },
      ]}
      actions={({ busy, set }) => (
        <>
          <Link to="/forgot-password" className="-mt-2 self-end text-xs text-text-muted hover:text-primary hover:underline">
            {t('fields.forgot')}
          </Link>
          <Button type="submit" loading={busy}>
            {busy ? t('signIn.submitting') : choosing ? t('choose.submit') : needsMfaCode ? t('signIn.verify') : t('signIn.submit')}
          </Button>
          {!showSample || locked ? null : (
            <button
              type="button"
              className="text-center text-xs text-text-muted underline-offset-2 hover:text-primary hover:underline"
              onClick={() => set(SAMPLE_CREDENTIALS)}
            >
              {t('sample', { email: SAMPLE_CREDENTIALS.email })}
            </button>
          )}
        </>
      )}
    />
  );
}
