import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { Location } from 'react-router-dom';
import { z } from 'zod';

import { useMfaCodeField } from './useMfaCodeField.js';
import { login } from '../../shared/api/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Button, Form, asTyped } from '../../shared/ui/index.js';

interface LoginLocationState {
  from?: Location;
}

interface LoginValues {
  email: string;
  password: string;
  mfaCode: string;
}

/** UI-demo only — no backend account exists yet behind these credentials. */
const SAMPLE_CREDENTIALS: LoginValues = { email: 'demo@booksERP.dev', password: 'Demo@1234', mfaCode: '' };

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

  async function signIn({ email, password, mfaCode }: LoginValues) {
    const result = await login({ email, password, ...(mfaCode ? { mfaCode } : {}) });
    if ('mfaRequired' in result) {
      setNeedsMfaCode(true);
      return;
    }
    useSessionStore.getState().signIn(result);
    const from = (location.state as LoginLocationState | null)?.from;
    navigate(from ? `${from.pathname}${from.search}` : '/', { replace: true });
  }

  function emailRule(value: unknown): string | undefined {
    if (value === '') return t('validation.emailRequired');
    return z.string().email().safeParse(value).success ? undefined : t('validation.emailInvalid');
  }

  return (
    <Form
      className="gap-4"
      bodyClassName="gap-4"
      columns={1}
      initialValues={{ email: '', password: '', mfaCode: '' }}
      toBody={asTyped}
      onSubmit={signIn}
      fields={[
        {
          name: 'email',
          id: 'email',
          type: 'email',
          label: t('fields.email'),
          placeholder: t('fields.emailPlaceholder'),
          autoComplete: 'username',
          disabled: needsMfaCode,
          validation: { custom: emailRule },
        },
        {
          name: 'password',
          id: 'password',
          type: 'password',
          label: t('fields.password'),
          placeholder: t('fields.passwordPlaceholder'),
          autoComplete: 'current-password',
          disabled: needsMfaCode,
          validation: { custom: (value) => (value === '' ? t('validation.passwordRequired') : undefined) },
        },
        { ...mfaCodeField, autoFocus: true, show: () => needsMfaCode },
      ]}
      actions={({ busy, set }) => (
        <>
          <a href="#forgot-password" className="-mt-2 self-end text-xs text-text-muted hover:text-primary hover:underline">
            {t('fields.forgot')}
          </a>
          <Button type="submit" loading={busy}>
            {busy ? t('signIn.submitting') : needsMfaCode ? t('signIn.verify') : t('signIn.submit')}
          </Button>
          {needsMfaCode ? null : (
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
